import type { INestApplication } from '@nestjs/common';
import { ORG_LOGO_MAX_BYTES, apiErrorSchema, organizationResponseSchema } from '@takt/contracts';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const png = (width = 800, height = 600) =>
  sharp({ create: { width, height, channels: 3, background: '#4f3fe6' } })
    .png()
    .toBuffer();

describe('organization logo routes (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  const upload = (cookie: string[], orgId: string, file: Buffer, type = 'image/png') =>
    request(app.getHttpServer())
      .put(`/api/organizations/${orgId}/logo`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'logo.png', contentType: type });
  const fetchLogo = (cookie: string[], url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set('Cookie', cookie)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
  const logoUrl = (res: request.Response) =>
    organizationResponseSchema.parse(res.body).logoUrl as string;

  const setup = async (role: 'owner' | 'admin' | 'member' = 'owner') => {
    const owner = await kit.signUp();
    const org = await kit.createOrganization(owner.cookie);
    if (role === 'owner') return { org, cookie: owner.cookie, owner };
    const other = await kit.signUp();
    await kit.addMember(org.id, other.email, role);
    return { org, cookie: other.cookie, owner };
  };

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores a PNG as a 256x256 WebP and serves it at the address from the settings', async () => {
    const { org, cookie } = await setup('admin');

    const res = await upload(cookie, org.id, await png()).expect(200);

    const url = logoUrl(res);
    expect(url).toMatch(/^\/api\/organization-logos\/[0-9a-f-]{36}$/);
    const served = await fetchLogo(cookie, url).expect(200);
    expect(await sharp(served.body as Buffer).metadata()).toMatchObject({
      format: 'webp',
      width: 256,
      height: 256,
    });
    const settings = await kit.send('get', `/api/organizations/${org.id}`, cookie).expect(200);
    expect(settings.body.logoUrl).toBe(url);
  });

  it('serves the logo with the cache and security headers to any signed-in user', async () => {
    const { org, cookie } = await setup();
    const url = logoUrl(await upload(cookie, org.id, await png()).expect(200));

    const res = await fetchLogo((await kit.signUp()).cookie, url).expect(200);

    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'");
  });

  it('requires a session to read a logo', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/organization-logos/0192f3a0-0000-7000-8000-000000000001',
    );

    expect(res.status).toBe(401);
  });

  it('rejects a file larger than 5 MB with LOGO_TOO_LARGE', async () => {
    const { org, cookie } = await setup();

    const res = await upload(cookie, org.id, Buffer.alloc(ORG_LOGO_MAX_BYTES + 1)).expect(413);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'LOGO_TOO_LARGE' });
  });

  it('rejects a text file named .png with LOGO_INVALID_IMAGE and keeps the logo', async () => {
    const { org, cookie } = await setup();
    const url = logoUrl(await upload(cookie, org.id, await png()).expect(200));

    const res = await upload(cookie, org.id, Buffer.from('not an image')).expect(400);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'LOGO_INVALID_IMAGE' });
    await fetchLogo(cookie, url).expect(200);
  });

  it('rejects a request without a file', async () => {
    const { org, cookie } = await setup();

    const res = await request(app.getHttpServer())
      .put(`/api/organizations/${org.id}/logo`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .field('other', 'x')
      .expect(400);

    expect(apiErrorSchema.parse(res.body)).toMatchObject({ code: 'LOGO_INVALID_IMAGE' });
  });

  it('gives a new address on re-upload and answers 404 at the old one', async () => {
    const { org, cookie } = await setup();
    const oldUrl = logoUrl(await upload(cookie, org.id, await png()).expect(200));

    const newUrl = logoUrl(await upload(cookie, org.id, await png(400, 400)).expect(200));

    expect(newUrl).not.toBe(oldUrl);
    await fetchLogo(cookie, oldUrl).expect(404);
    await fetchLogo(cookie, newUrl).expect(200);
  });

  it('removes the logo and answers 404 at its old address', async () => {
    const { org, cookie } = await setup();
    const url = logoUrl(await upload(cookie, org.id, await png()).expect(200));

    const res = await kit.send('delete', `/api/organizations/${org.id}/logo`, cookie).expect(200);

    expect(organizationResponseSchema.parse(res.body).logoUrl).toBeNull();
    await fetchLogo(cookie, url).expect(404);
  });

  it('refuses a Member who uploads or removes the logo', async () => {
    const { org, cookie } = await setup('member');

    const uploaded = await upload(cookie, org.id, await png()).expect(403);
    const removed = await kit
      .send('delete', `/api/organizations/${org.id}/logo`, cookie)
      .expect(403);

    expect(apiErrorSchema.parse(uploaded.body).code).toBe('FORBIDDEN_ROLE');
    expect(apiErrorSchema.parse(removed.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('answers 404 for an address that was never issued and for a malformed id', async () => {
    const { cookie } = await setup();

    const unknown = await fetchLogo(
      cookie,
      '/api/organization-logos/0192f3a0-0000-7000-8000-000000000001',
    );
    const malformed = await fetchLogo(cookie, '/api/organization-logos/not-a-uuid');

    expect([unknown.status, malformed.status]).toEqual([404, 404]);
  });
});
