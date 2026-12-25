import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppConfigModule } from '../config/app-config.module.js';
import { JobScheduler, type ScheduledJob } from './job-scheduler.js';
import { JobsModule } from './jobs.module.js';
import { PgBossConnection } from './pg-boss-connection.js';

// Twelve hours away from now, so the schedule is never due while a test runs.
const DAILY = `0 ${(new Date().getUTCHours() + 12) % 24} * * *`;

describe('PgBossJobScheduler', () => {
  let pool: Pool;
  let app: INestApplication | undefined;
  let names: string[] = [];

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
    // Other test files run cron passes too, so a left over schedule would keep sending jobs.
    await pool.query(`DELETE FROM pgboss.schedule WHERE name = ANY($1)`, [names]);
    await pool.query(`DELETE FROM pgboss.job WHERE name = ANY($1)`, [names]);
    names = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  /** Every test has its own job name, because the database is shared. */
  function jobName() {
    const name = `test-job-${randomUUID()}`;
    names.push(name);
    return name;
  }

  async function startApp(...jobs: ScheduledJob[]) {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, JobsModule],
    }).compile();
    app = moduleRef.createNestApplication();
    const scheduler = app.get(JobScheduler);
    for (const job of jobs) scheduler.register(job);
    await app.init();
    return app;
  }

  async function send(name: string) {
    const boss = await app!.get(PgBossConnection).started();
    await boss.send(name, {});
  }

  it('runs a job taken from its queue', async () => {
    const name = jobName();
    const run = vi.fn<() => Promise<void>>(() => Promise.resolve());
    await startApp({ name, cron: DAILY, run });

    await send(name);

    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  });

  it('logs a failed run with the job name and leaves the job to be retried', async () => {
    const name = jobName();
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const run = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('database is away'))
      .mockResolvedValue(undefined);
    await startApp({ name, cron: DAILY, run });
    const storedJob = async () => {
      const result = await pool.query<{ state: string; retry_limit: number; retry_delay: number }>(
        `SELECT state, retry_limit, retry_delay FROM pgboss.job WHERE name = $1`,
        [name],
      );
      return result.rows[0];
    };

    await send(name);

    await vi.waitFor(async () => expect((await storedJob())?.state).toBe('retry'), {
      timeout: 10_000,
    });
    expect(await storedJob()).toMatchObject({ retry_limit: 2, retry_delay: 60 });
    expect(String(errorLog.mock.calls[0]?.[0])).toContain(name);
    expect(String(errorLog.mock.calls[0]?.[0])).toContain('database is away');
    // The retry is due in a minute. The test does not wait for it.
    await pool.query(`UPDATE pgboss.job SET start_after = now() WHERE name = $1`, [name]);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2), { timeout: 10_000 });
  });

  it('keeps one schedule row after the application is started twice', async () => {
    const name = jobName();
    const job = { name, cron: DAILY, run: () => Promise.resolve() };

    await (await startApp(job)).close();
    await startApp(job);

    const rows = await pool.query(
      `SELECT cron, timezone, options->>'missed' AS missed FROM pgboss.schedule WHERE name = $1`,
      [name],
    );
    expect(rows.rows).toEqual([{ cron: DAILY, timezone: 'UTC', missed: 'once' }]);
    const queue = await pool.query(`SELECT policy FROM pgboss.queue WHERE name = $1`, [name]);
    expect(queue.rows).toEqual([{ policy: 'exclusive' }]);
  });

  it('refuses a second job with the same name', async () => {
    const name = jobName();
    const job = { name, cron: DAILY, run: () => Promise.resolve() };

    await expect(startApp(job, job)).rejects.toThrow(name);
  });

  it('runs a job once after a restart when two daily runs were missed', async () => {
    const name = jobName();
    const run = vi.fn<() => Promise<void>>(() => Promise.resolve());
    await (await startApp({ name, cron: DAILY, run })).close();
    // To pg-boss this looks like two days without a running server.
    await pool.query(`UPDATE pgboss.version SET cron_on = cron_on - interval '2 days'`);
    await pool.query(
      `UPDATE pgboss.schedule
       SET created_on = created_on - interval '2 days', sent_on = sent_on - interval '2 days'
       WHERE name = $1`,
      [name],
    );
    expect(run).not.toHaveBeenCalled();

    await startApp({ name, cron: DAILY, run });

    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), { timeout: 15_000 });
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    expect(run).toHaveBeenCalledTimes(1);
    const jobs = await pool.query(`SELECT 1 FROM pgboss.job WHERE name = $1`, [name]);
    expect(jobs.rowCount).toBe(1);
  });
});
