import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/create-test-app.js';
import { ORIGIN, PASSWORD, sessionCookie, signUpBody } from '../../test/auth-helpers.js';

describe('GET /api/auth-providers (integration)', () => {
  describe('with GitHub keys', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
    });

    it('reports GitHub as enabled to a guest without a cookie', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth-providers').expect(200);

      expect(res.body).toEqual({ github: true });
    });
  });

  describe('without GitHub keys', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createTestApp({ github: false });
    });

    afterAll(async () => {
      await app.close();
    });

    it('reports GitHub as disabled to a guest without a cookie', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth-providers').expect(200);

      expect(res.body).toEqual({ github: false });
    });

    it('rejects starting a GitHub sign-in', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/sign-in/social')
        .set('Origin', ORIGIN)
        .send({ provider: 'github', callbackURL: '/onboarding' });

      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.url).toBeUndefined();
    });

    it('still signs in with email and password', async () => {
      const body = signUpBody();
      await request(app.getHttpServer())
        .post('/api/auth/sign-up/email')
        .set('Origin', ORIGIN)
        .send(body)
        .expect(200);

      const res = await request(app.getHttpServer())
        .post('/api/auth/sign-in/email')
        .set('Origin', ORIGIN)
        .send({ email: body.email, password: PASSWORD })
        .expect(200);

      expect(sessionCookie(res)).toBeDefined();
    });
  });
});
