import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PgBoss } from 'pg-boss';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppConfigModule } from '../config/app-config.module.js';
import { JobsModule } from './jobs.module.js';
import { PgBossConnection } from './pg-boss-connection.js';

describe('PgBossConnection', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  async function startApp() {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, JobsModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    return app;
  }

  it('returns one started instance to every caller', async () => {
    const start = vi.spyOn(PgBoss.prototype, 'start');
    const connection = (await startApp()).get(PgBossConnection);

    const first = connection.started();
    const second = connection.started();

    expect(second).toBe(first);
    expect(await second).toBe(await first);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('does not start pg-boss while nobody asks for it', async () => {
    const start = vi.spyOn(PgBoss.prototype, 'start');
    const stop = vi.spyOn(PgBoss.prototype, 'stop');

    await (await startApp()).close();
    app = undefined;

    expect(start).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });
});
