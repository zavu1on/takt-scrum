import { request as rawRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DAY_SECONDS, ORIGIN, sessionCookie } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { organizationTestKit } from '../../test/organization-test-helpers.js';
import { ViewInvitationByTokenUseCase } from '../modules/organizations/application/use-cases/view-invitation-by-token.use-case.js';
import { ListProjectsUseCase } from '../modules/projects/application/use-cases/list-projects.use-case.js';

interface LogRecord extends Record<string, unknown> {
  request_id?: string;
  msg: string;
}

/** Both the signed value of the cookie and the session token inside it. */
const secretsOf = (cookie: string) => {
  const value = cookie.split(';')[0]!.split('=').slice(1).join('=');
  return [value, decodeURIComponent(value).split('.')[0]!];
};

// The logger keeps its root instance statically, so all log tests share this file and one app.
describe('request log (integration)', () => {
  const lines: string[] = [];
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  const http = () => request(app.getHttpServer());

  /** Everything written to the log so far. Secrets are searched here, in all records at once. */
  const log = () => lines.join('');

  const records = () => lines.map((line) => JSON.parse(line) as LogRecord);

  /** The record of a finished request. It is written after the response, so the test waits for it. */
  const completed = (requestId: string) =>
    vi.waitFor(() => {
      const record = records().find(
        (entry) => entry.request_id === requestId && entry.res !== undefined,
      );
      expect(record).toBeDefined();
      return record!;
    });

  beforeAll(async () => {
    app = await createTestApp({ logs: { write: (line) => void lines.push(line) } });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('writes only the allowed fields of a request and its response', async () => {
    await request(app.getHttpServer())
      .get('/api/health')
      .set('User-Agent', 'TaktTest/1.0')
      .set('X-Request-Id', 'req-1')
      .expect(200);

    const record = await completed('req-1');

    expect(Object.keys(record).toSorted()).toEqual(
      [
        'hostname',
        'level',
        'msg',
        'pid',
        'req',
        'request_id',
        'res',
        'responseTime',
        'time',
      ].toSorted(),
    );
    expect(record.req).toEqual({
      method: 'GET',
      path: '/api/health',
      ip: expect.stringMatching(/^(::ffff:127\.0\.0\.1|127\.0\.0\.1|::1)$/),
      user_agent: 'TaktTest/1.0',
    });
    expect(record.res).toEqual({ statusCode: 200 });
    expect(record.responseTime).toEqual(expect.any(Number));
  });

  it('leaves the search text out of the record', async () => {
    const { cookie } = await kit.signUp();
    const org = await kit.createOrganization(cookie);

    await kit
      .send('get', `/api/organizations/${org.id}/issues/search`, cookie)
      .query({ q: 'зарплата' })
      .set('X-Request-Id', 'req-search')
      .expect(200);

    const record = await completed('req-search');
    expect(record.req).toMatchObject({ path: `/api/organizations/${org.id}/issues/search` });
    expect(log()).not.toContain('зарплата');
    expect(log().toLowerCase()).not.toContain(encodeURIComponent('зарплата').toLowerCase());
    expect(log()).not.toContain('q=');
    expect(log()).not.toContain('"q"');
  });

  it('leaves a header it does not know out of the log', async () => {
    await http()
      .get('/api/health')
      .set('X-Api-Key', 'secret-key-1')
      .set('X-Request-Id', 'req-api-key')
      .expect(200);

    await completed('req-api-key');
    expect(log().toLowerCase()).not.toContain('x-api-key');
    expect(log()).not.toContain('secret-key-1');
  });

  it('leaves the session cookie and the Authorization header out of the log', async () => {
    const { cookie } = await kit.signUp();

    await kit
      .send('get', '/api/me', cookie)
      .set('Authorization', 'Bearer secret-1')
      .set('X-Request-Id', 'req-cookie')
      .expect(200);

    await completed('req-cookie');
    for (const secret of secretsOf(sessionCookie({ headers: { 'set-cookie': cookie } })!)) {
      expect(log()).not.toContain(secret);
    }
    expect(log()).not.toContain('secret-1');
  });

  it('leaves the new cookie of a renewed session out of the log', async () => {
    const { cookie, email } = await kit.signUp();
    const user = await kit.prisma.user.findUniqueOrThrow({ where: { email } });
    // A session that was last renewed 2 days ago is renewed by the next request.
    const renewedAt = new Date(Date.now() - 2 * DAY_SECONDS * 1000);
    await kit.prisma.session.updateMany({
      where: { userId: user.id },
      data: {
        createdAt: renewedAt,
        updatedAt: renewedAt,
        expiresAt: new Date(renewedAt.getTime() + 30 * DAY_SECONDS * 1000),
      },
    });

    const res = await kit
      .send('get', '/api/me', cookie)
      .set('X-Request-Id', 'req-renewal')
      .expect(200);

    await completed('req-renewal');
    const renewed = sessionCookie(res);
    expect(renewed).toBeDefined();
    for (const secret of secretsOf(renewed!)) expect(log()).not.toContain(secret);
  });

  it('logs the invitation view without the token, even from the Referer', async () => {
    await http()
      .get('/api/invitations?token=token-1')
      .set('Referer', 'http://localhost:3000/invite/token-1')
      .set('X-Request-Id', 'req-view')
      .expect(404);

    const record = await completed('req-view');
    expect(record.req).toMatchObject({ path: '/api/invitations' });
    expect(log()).not.toContain('token-1');
  });

  it.each([
    ['/api/invitations/token-1/accept', '/api/invitations/[Redacted]/accept', 'req-accept'],
    ['/api/invitations/token-1/decline', '/api/invitations/[Redacted]/decline', 'req-decline'],
    ['/api/%69nvitations/token-1/accept', '/api/%69nvitations/[Redacted]/accept', 'req-encoded'],
    ['/API/Invitations/token-1/accept', '/API/Invitations/[Redacted]/accept', 'req-case'],
  ])('logs the answer to an invitation at %s without the token', async (url, path, id) => {
    const { cookie } = await kit.signUp({ name: 'Вера' });

    await kit.send('post', url, cookie).set('X-Request-Id', id).expect(404);

    const record = await completed(id);
    expect(record.req).toMatchObject({ path });
    expect(log()).not.toContain('token-1');
  });

  it('logs a server error with its method, path and stack, but without the token', async () => {
    const view = vi
      .spyOn(app.get(ViewInvitationByTokenUseCase), 'execute')
      .mockRejectedValueOnce(new Error('the database is down'));
    await http().get('/api/invitations?token=token-1').set('X-Request-Id', 'req-error').expect(500);

    await completed('req-error');
    const error = records().find(
      (entry) => entry.request_id === 'req-error' && entry.res === undefined,
    );
    expect(error).toMatchObject({
      msg: 'Unhandled exception on GET /api/invitations',
      req: { method: 'GET', path: '/api/invitations' },
      err: { stack: expect.stringContaining('the database is down') },
    });
    expect(log()).not.toContain('token-1');
    view.mockRestore();
  });

  /** Anna with her organization "Acme" and her user id. */
  const member = async () => {
    const { cookie, email } = await kit.signUp();
    const user = await kit.prisma.user.findUniqueOrThrow({ where: { email } });
    const org = await kit.createOrganization(cookie);
    return { cookie, userId: user.id, orgId: org.id };
  };

  it('names the user and the organization in the record of a member request', async () => {
    const { cookie, userId, orgId } = await member();

    await kit
      .send('get', `/api/organizations/${orgId}/projects`, cookie)
      .set('X-Request-Id', 'req-member')
      .expect(200);

    expect(await completed('req-member')).toMatchObject({
      request_id: 'req-member',
      user_id: userId,
      org_id: orgId,
    });
  });

  it('names the user and the organization in the record of an error', async () => {
    const { cookie, userId, orgId } = await member();
    const list = vi
      .spyOn(app.get(ListProjectsUseCase), 'execute')
      .mockRejectedValueOnce(new Error('the database is down'));

    await kit
      .send('get', `/api/organizations/${orgId}/projects`, cookie)
      .set('X-Request-Id', 'req-member-error')
      .expect(500);

    await completed('req-member-error');
    const error = records().find(
      (entry) => entry.request_id === 'req-member-error' && entry.res === undefined,
    );
    expect(error).toMatchObject({
      request_id: 'req-member-error',
      user_id: userId,
      org_id: orgId,
    });
    list.mockRestore();
  });

  it('does not name an organization where the user is not a member', async () => {
    const { cookie, userId } = await member();
    const beta = await member();

    await kit
      .send('get', `/api/organizations/${beta.orgId}/projects`, cookie)
      .set('X-Request-Id', 'req-foreign')
      .expect(404);

    const record = await completed('req-foreign');
    expect(record).toMatchObject({ user_id: userId, res: { statusCode: 404 } });
    expect(record).not.toHaveProperty('org_id');
  });

  it('names neither a user nor an organization in the record of a guest request', async () => {
    await http().get('/api/health').set('X-Request-Id', 'req-guest').expect(200);

    const record = await completed('req-guest');
    expect(record).not.toHaveProperty('user_id');
    expect(record).not.toHaveProperty('org_id');
  });

  // A client of a proxy sends the whole URL as the request target, and Express still routes it.
  it('logs a request in the absolute form without the token', async () => {
    const server = app.getHttpServer();
    if (!server.listening) await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;

    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = rawRequest({
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: 'http://127.0.0.1/api/invitations/token-1/accept',
        headers: { 'X-Request-Id': 'req-absolute', Origin: ORIGIN },
      });
      req.on('response', (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });

    // 401, not 404: the route exists and asks for a session.
    expect(status).toBe(401);
    await completed('req-absolute');
    expect(log()).not.toContain('token-1');
  });
});
