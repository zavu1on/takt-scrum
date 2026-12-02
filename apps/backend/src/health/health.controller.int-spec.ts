import type { INestApplication } from '@nestjs/common';
import { healthResponseSchema } from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/create-test-app.js';

describe('HealthController (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health reports the database as up', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);

    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.details['database']?.status).toBe('up');
  });
});
