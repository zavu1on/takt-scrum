import { Controller, Get, type INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, sessionCookie, signUpBody } from '../../test/auth-helpers.js';
import { APP_OPTIONS } from '../app-options.js';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';

let executions = 0;

@Controller('origin-probe')
class OriginProbeController {
  @Post()
  write() {
    executions += 1;
    return { ok: true };
  }

  @Get()
  read() {
    executions += 1;
    return { ok: true };
  }
}

@Module({ controllers: [OriginProbeController] })
class OriginProbeModule {}

describe('OriginGuard (integration)', () => {
  let app: INestApplication;
  let cookie: string;

  const post = () => request(app.getHttpServer()).post('/api/origin-probe').set('Cookie', cookie);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, OriginProbeModule],
    }).compile();
    app = moduleRef.createNestApplication(APP_OPTIONS);
    configureApp(app);
    await app.init();

    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody())
      .expect(200);
    cookie = sessionCookie(res)!.split(';')[0]!;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    executions = 0;
  });

  it('rejects a POST from a foreign origin with 403 and does not run the route', async () => {
    await post().set('Origin', 'http://evil.example').expect(403);

    expect(executions).toBe(0);
  });

  it('rejects a foreign origin before it checks the session', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/origin-probe')
      .set('Origin', 'http://evil.example');

    expect(res.status).toBe(403);
  });

  it('rejects a POST with Sec-Fetch-Site: same-site (another port of the same host)', async () => {
    await post().set('Sec-Fetch-Site', 'same-site').expect(403);

    expect(executions).toBe(0);
  });

  it('accepts a POST from the frontend', async () => {
    await post().set('Origin', ORIGIN).set('Sec-Fetch-Site', 'same-origin').expect(201);

    expect(executions).toBe(1);
  });

  it('accepts a POST without Origin and Sec-Fetch-Site', async () => {
    const res = await post();

    expect(res.status).toBe(201);
  });

  it('does not check a safe method', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/origin-probe')
      .set('Cookie', cookie)
      .set('Origin', 'http://evil.example');

    expect(res.status).toBe(200);
  });
});
