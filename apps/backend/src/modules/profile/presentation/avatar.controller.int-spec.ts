import type { INestApplication } from '@nestjs/common';
import { AVATAR_MAX_BYTES, apiErrorSchema, currentUserResponseSchema } from '@takt/contracts';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, setCookies, signUpBody, uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import {
  aGithubProfile,
  githubOAuth,
  newAgent,
  runGithubFlow,
} from '../../../../test/github-oauth.js';
import { InMemoryObjectStorage } from '../../../storage/testing/in-memory-object-storage.js';
import { ObjectStorage } from '../../../storage/application/ports/object-storage.js';

const png = (width = 800, height = 600) =>
  sharp({ create: { width, height, channels: 3, background: '#4f3fe6' } })
    .png()
    .toBuffer();
const avatarUrl = (res: request.Response) =>
  currentUserResponseSchema.parse(res.body).avatarUrl as string;

describe('avatar routes (integration)', () => {
  let app: INestApplication;
  let storage: InMemoryObjectStorage;

  const signUp = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody())
      .expect(200);
    return setCookies(res);
  };
  const upload = (cookie: string[], file: Buffer, filename = 'photo.png', type = 'image/png') =>
    request(app.getHttpServer())
      .put('/api/me/avatar')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .attach('file', file, { filename, contentType: type });
  const remove = (cookie: string[]) =>
    request(app.getHttpServer())
      .delete('/api/me/avatar')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie);
  const fetchAvatar = (cookie: string[], url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set('Cookie', cookie)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  beforeAll(async () => {
    githubOAuth.listen();
    app = await createTestApp();
    storage = app.get(ObjectStorage) as InMemoryObjectStorage;
  });

  afterAll(async () => {
    await app.close();
    githubOAuth.close();
  });

  it('stores a PNG as a 256x256 WebP and serves it at the returned address', async () => {
    const cookie = await signUp();

    const res = await upload(cookie, await png()).expect(200);

    const url = avatarUrl(res);
    expect(url).toMatch(/^\/api\/avatars\/[0-9a-f-]{36}$/);
    const served = await fetchAvatar(cookie, url).expect(200);
    expect(await sharp(served.body as Buffer).metadata()).toMatchObject({
      format: 'webp',
      width: 256,
      height: 256,
    });
  });

  it('accepts a WebP upload', async () => {
    const cookie = await signUp();
    const webp = await sharp({
      create: { width: 300, height: 300, channels: 3, background: '#fff' },
    })
      .webp()
      .toBuffer();

    const res = await upload(cookie, webp, 'photo.webp', 'image/webp').expect(200);

    const served = await fetchAvatar(cookie, avatarUrl(res)).expect(200);
    expect(await sharp(served.body as Buffer).metadata()).toMatchObject({
      width: 256,
      height: 256,
    });
  });

  it('serves the avatar to another signed-in user with the cache and security headers', async () => {
    const anna = await signUp();
    const boris = await signUp();
    const url = avatarUrl(await upload(anna, await png()).expect(200));

    const res = await fetchAvatar(boris, url).expect(200);

    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'");
  });

  it('rejects a file larger than 5 MB and keeps the avatar', async () => {
    const cookie = await signUp();
    const url = avatarUrl(await upload(cookie, await png()).expect(200));

    const res = await upload(cookie, Buffer.alloc(AVATAR_MAX_BYTES + 1)).expect(413);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({
      statusCode: 413,
      code: 'AVATAR_TOO_LARGE',
    });
    await fetchAvatar(cookie, url).expect(200);
  });

  it('rejects a text file that is named photo.png and has the type image/png', async () => {
    const cookie = await signUp();

    const res = await upload(cookie, Buffer.from('not an image')).expect(400);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'AVATAR_INVALID_IMAGE' });
  });

  it('rejects a GIF', async () => {
    const cookie = await signUp();
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } })
      .gif()
      .toBuffer();

    const res = await upload(cookie, gif, 'photo.gif', 'image/gif').expect(400);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'AVATAR_INVALID_IMAGE' });
  });

  it('rejects a request without a file', async () => {
    const cookie = await signUp();

    const res = await request(app.getHttpServer())
      .put('/api/me/avatar')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .field('other', 'x')
      .expect(400);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'AVATAR_INVALID_IMAGE' });
  });

  it('gives a new address on re-upload and answers 404 at the old one', async () => {
    const cookie = await signUp();
    const oldUrl = avatarUrl(await upload(cookie, await png()).expect(200));

    const newUrl = avatarUrl(await upload(cookie, await png(400, 400)).expect(200));

    expect(newUrl).not.toBe(oldUrl);
    await fetchAvatar(cookie, oldUrl).expect(404);
    await fetchAvatar(cookie, newUrl).expect(200);
  });

  it('removes an uploaded avatar and answers 404 at its address', async () => {
    const cookie = await signUp();
    const url = avatarUrl(await upload(cookie, await png()).expect(200));

    const res = await remove(cookie).expect(200);

    expect(currentUserResponseSchema.parse(res.body).avatarUrl).toBeNull();
    await fetchAvatar(cookie, url).expect(404);
    expect(
      storage.keys().some((key) => url.endsWith(key.slice('avatars/'.length, -'.webp'.length))),
    ).toBe(false);
  });

  it('removes the GitHub avatar', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile({ name: 'Борис' }), [{ email, primary: true, verified: true }]);
    const agent = newAgent(app);
    await runGithubFlow(agent, '/api/auth/sign-in/social', {
      requestSignUp: true,
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });

    const res = await agent.delete('/api/me/avatar').set('Origin', ORIGIN).expect(200);

    expect(currentUserResponseSchema.parse(res.body).avatarUrl).toBeNull();
  });

  it('answers 404 for an address that was never issued and for a malformed id', async () => {
    const cookie = await signUp();

    const unknown = await fetchAvatar(cookie, '/api/avatars/0190a000-0000-7000-8000-0000000000aa');
    const malformed = await fetchAvatar(cookie, '/api/avatars/not-an-id');

    expect([unknown.status, malformed.status]).toEqual([404, 404]);
  });

  it('answers 401 without a session on all three routes', async () => {
    const cookie = await signUp();
    const url = avatarUrl(await upload(cookie, await png()).expect(200));
    const server = request(app.getHttpServer());

    const statuses = [
      (await server.get(url)).status,
      (
        await server
          .put('/api/me/avatar')
          .set('Origin', ORIGIN)
          .attach('file', await png(), 'a.png')
      ).status,
      (await server.delete('/api/me/avatar').set('Origin', ORIGIN)).status,
    ];

    expect(statuses).toEqual([401, 401, 401]);
  });
});
