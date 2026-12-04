---
title: Use Supertest for E2E Testing
impact: HIGH
impactDescription: Validates the full request/response cycle
tags: testing, e2e, supertest, integration, vitest, testcontainers
---

## Use Supertest for E2E Testing

End-to-end tests use Supertest to make real HTTP requests against your NestJS application. They test the full stack including middleware, guards, pipes, and interceptors. E2E tests catch integration issues that unit tests miss. In Takt these tests are named `*.int-spec.ts`, sit next to the code they cover, run with Vitest, and use a real Postgres started by Testcontainers in the Vitest global setup. Always build the app through the same `configureApp(app)` that `main.ts` uses, so tests run the production pipes, filters and prefix.

**Incorrect (no proper E2E setup or teardown):**

```typescript
// Only unit test controllers
describe('UsersController', () => {
  it('should return users', async () => {
    const service = { findAll: vi.fn().mockResolvedValue([]) };
    const controller = new UsersController(service as any);

    const result = await controller.findAll();

    expect(result).toEqual([]);
    // Doesn't test: routes, guards, pipes, serialization
  });
});

// E2E tests without proper setup/teardown
describe('Users API', () => {
  it('should create user', async () => {
    const app = await NestFactory.create(AppModule);
    // No proper initialization
    // No configureApp(), so the global pipe and filter are missing
    // No cleanup after test
    // Hits the developer's real database
  });
});

// Re-declaring global setup by hand in every test (drifts from production)
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

**Correct (shared configureApp, Testcontainers, Supertest):**

```typescript
// src/configure-app.ts - shared by main.ts and integration tests
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}

// test/create-test-app.ts
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app);
  await app.init();
  return app;
}

// test/global-setup.ts - one Postgres container per Vitest run
import { execFileSync } from 'node:child_process';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

let container: StartedPostgreSqlContainer | undefined;

export async function setup(project: TestProject) {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();
  const databaseUrl = container.getConnectionUri();

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });

  project.provide('databaseUrl', databaseUrl);
}

export async function teardown() {
  await container?.stop();
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

// test/setup-env.ts - each test worker reads the container URL
import { inject } from 'vitest';

process.env.DATABASE_URL = inject('databaseUrl');
```

```typescript
// src/health/health.controller.int-spec.ts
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

    // Validate the response against the shared contract, not ad-hoc property checks
    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.details['database']?.status).toBe('up');
  });
});

// Validation and error paths go through the real global pipe and filter
// (same file, inside the describe above so `app` is in scope)
describe('/users (POST)', () => {
  it('should return 400 for invalid email', async () => {
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ name: 'John', email: 'invalid-email' })
      .expect(400);
  });

  it('should return 404 for non-existent user', async () => {
    await request(app.getHttpServer())
      .get('/api/users/00000000-0000-0000-0000-000000000000')
      .expect(404);
  });
});

// Database isolation: clean tables between tests through PrismaService
import { beforeEach } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';

describe('Orders API (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    // Clean database between tests
    await prisma.order.deleteMany();
  });

  afterAll(async () => {
    await app.close(); // Also disconnects Prisma via onModuleDestroy
  });
});
```

Reference: [NestJS E2E Testing](https://docs.nestjs.com/fundamentals/testing#end-to-end-testing)
