import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema } from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../test/create-test-app.js';

describe('configureApp (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('generates an x-request-id when none is sent', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);

    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('echoes an incoming x-request-id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .set('x-request-id', 'test-request-id')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('test-request-id');
  });

  it('returns unknown routes as ApiError with requestId', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/does-not-exist')
      .set('x-request-id', 'missing-route')
      .expect(404);

    const body = apiErrorSchema.parse(res.body);
    expect(body.statusCode).toBe(404);
    expect(body.requestId).toBe('missing-route');
  });

  it('serves the OpenAPI document with /api/health and its response schema', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);

    const operation = res.body.paths['/api/health']?.get;
    expect(operation).toBeDefined();
    expect(JSON.stringify(operation.responses['200'])).toContain('shutting_down');
  });
});
