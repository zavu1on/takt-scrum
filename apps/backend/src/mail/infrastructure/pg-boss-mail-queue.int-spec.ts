import { Logger, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppConfigModule } from '../../config/app-config.module.js';
import { MailQueue } from '../application/ports/mail-queue.js';
import { MailTransport } from '../application/ports/mail-transport.js';
import { ResetPasswordMessage, VerifyEmailMessage } from '../domain/mail-message.js';
import { InMemoryMailTransport } from '../testing/in-memory-mail-transport.js';
import { MailModule } from '../mail.module.js';
import type { MailQueueOptions } from './mail-queue-options.js';

const fastOptions: MailQueueOptions = {
  retryDelaySeconds: 1,
  // Fixed delays keep the retry tests fast and free of random jitter.
  retryBackoff: false,
  pollingIntervalSeconds: 0.5,
};

describe('PgBossMailQueue', () => {
  let pool: Pool;
  let app: INestApplication | undefined;

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
    // Jobs of one test must not be picked up by the worker of the next test.
    await pool.query(`DELETE FROM pgboss.job WHERE name = 'mail'`);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function startApp(
    transport: InMemoryMailTransport,
    options: MailQueueOptions = fastOptions,
  ) {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, MailModule.register({ queueOptions: options })],
    })
      .overrideProvider(MailTransport)
      .useValue(transport)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    return app.get(MailQueue);
  }

  async function jobsFor(address: string) {
    const result = await pool.query<{ state: string; data: unknown }>(
      `SELECT state, data FROM pgboss.job WHERE name = 'mail' AND data->>'to' = $1`,
      [address],
    );
    return result.rows;
  }

  it('delivers a queued mail to the transport', async () => {
    const transport = new InMemoryMailTransport();
    const queue = await startApp(transport);

    await queue.enqueue(new VerifyEmailMessage('deliver@example.com', 'https://takt.test/v?t=1'));

    await vi.waitFor(() => expect(transport.sent).toHaveLength(1), { timeout: 10_000 });
    expect(transport.sent[0]?.to).toBe('deliver@example.com');
    expect(transport.sent[0]?.text).toContain('https://takt.test/v?t=1');
  });

  it('delivers several mails at the same time, up to the configured worker concurrency', async () => {
    const transport = new InMemoryMailTransport();
    const originalSend = transport.send.bind(transport);
    let running = 0;
    let maxRunning = 0;
    vi.spyOn(transport, 'send').mockImplementation(async (mail) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await originalSend(mail);
      running -= 1;
    });
    const queue = await startApp(transport, { ...fastOptions, workerConcurrency: 4 });

    for (let i = 0; i < 12; i += 1) {
      await queue.enqueue(new VerifyEmailMessage(`par${i}@example.com`, `https://takt.test/p${i}`));
    }

    await vi.waitFor(() => expect(transport.sent).toHaveLength(12), { timeout: 15_000 });
    expect(maxRunning).toBeGreaterThan(1);
    expect(maxRunning).toBeLessThanOrEqual(4);
  });

  it('finishes enqueue while the mail server always fails and keeps the mail in the queue', async () => {
    const transport = new InMemoryMailTransport({ failTimes: 'always' });
    const queue = await startApp(transport, { ...fastOptions, retryDelaySeconds: 60 });

    await queue.enqueue(new ResetPasswordMessage('down@example.com', 'https://takt.test/r'));

    const jobs = await jobsFor('down@example.com');
    expect(jobs).toHaveLength(1);
    expect(transport.sent).toHaveLength(0);
  });
  it('delivers exactly once when the first attempt fails and the second succeeds', async () => {
    const transport = new InMemoryMailTransport({ failTimes: 1 });
    const send = vi.spyOn(transport, 'send');
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const queue = await startApp(transport);

    await queue.enqueue(new VerifyEmailMessage('retry@example.com', 'https://takt.test/retry'));

    await vi.waitFor(() => expect(transport.sent).toHaveLength(1), { timeout: 15_000 });
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    expect(transport.sent).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('stops after five attempts and logs the failure without the address and the link', async () => {
    const transport = new InMemoryMailTransport({ failTimes: 'always' });
    const send = vi.spyOn(transport, 'send');
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const queue = await startApp(transport);

    await queue.enqueue(
      new ResetPasswordMessage('perm@example.com', 'https://takt.test/perm-secret'),
    );

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(5), { timeout: 15_000 });
    await vi.waitFor(async () =>
      expect((await jobsFor('perm@example.com'))[0]?.state).toBe('failed'),
    );
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    expect(send).toHaveBeenCalledTimes(5);

    const logged = errorLog.mock.calls.map((call) => String(call[0])).join('\n');
    expect(logged).toContain('type=reset-password');
    expect(logged).toMatch(/jobId=[0-9a-f-]{36}/);
    expect(logged).not.toContain('perm@example.com');
    expect(logged).not.toContain('perm-secret');
  }, 40_000);

  it('removes a delivered job from the queue storage', async () => {
    const transport = new InMemoryMailTransport();
    const queue = await startApp(transport);

    await queue.enqueue(new VerifyEmailMessage('gone@example.com', 'https://takt.test/gone-link'));

    await vi.waitFor(() => expect(transport.sent).toHaveLength(1), { timeout: 10_000 });
    await vi.waitFor(async () => expect(await jobsFor('gone@example.com')).toHaveLength(0));
    const leftovers = await pool.query(
      `SELECT 1 FROM pgboss.job WHERE data::text LIKE '%gone-link%'`,
    );
    expect(leftovers.rowCount).toBe(0);
  });

  it('keeps a failed job for seven days', async () => {
    const transport = new InMemoryMailTransport();
    await startApp(transport);

    const queue = await pool.query<{ deletion_seconds: number }>(
      `SELECT deletion_seconds FROM pgboss.queue WHERE name = 'mail'`,
    );
    expect(queue.rows[0]?.deletion_seconds).toBe(7 * 24 * 60 * 60);
  });

  it.each([
    ['an unknown type', { type: 'newsletter', to: 'bad1@example.com', url: 'https://takt.test/x' }],
    ['a missing url', { type: 'verify-email', to: 'bad2@example.com' }],
  ])('does not send or retry a job with %s', async (_name, payload) => {
    const transport = new InMemoryMailTransport();
    const send = vi.spyOn(transport, 'send');
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await startApp(transport);
    const producer = new PgBoss(process.env.DATABASE_URL!);
    producer.on('error', () => {});
    await producer.start();
    try {
      await producer.send('mail', payload);
      await vi.waitFor(() => expect(errorLog).toHaveBeenCalled(), { timeout: 10_000 });
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    } finally {
      await producer.stop();
    }

    expect(send).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(await jobsFor(payload.to ?? '')).toHaveLength(0);
  });

  it('runs one set of workers when several modules import the mail module', async () => {
    const work = vi.spyOn(PgBoss.prototype, 'work');
    @Module({ imports: [MailModule.register()] })
    class FirstConsumerModule {}
    @Module({ imports: [MailModule.register()] })
    class SecondConsumerModule {}
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, FirstConsumerModule, SecondConsumerModule],
    })
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();
    app = moduleRef.createNestApplication();

    await app.init();

    expect(work.mock.calls.filter(([name]) => name === 'mail')).toHaveLength(1);
  });
});
