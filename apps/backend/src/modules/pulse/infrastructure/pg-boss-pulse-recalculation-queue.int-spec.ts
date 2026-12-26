import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppConfigModule } from '../../../config/app-config.module.js';
import { JobsModule } from '../../../jobs/jobs.module.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import {
  type PulseRecalculation,
  PulseRecalculationQueue,
} from '../application/ports/pulse-recalculation-queue.js';
import { RecalculateSprintPulseUseCase } from '../application/use-cases/recalculate-sprint-pulse.use-case.js';
import {
  PgBossPulseRecalculationQueue,
  PULSE_RECALCULATION_QUEUE_OPTIONS,
  type PulseRecalculationQueueOptions,
} from './pg-boss-pulse-recalculation-queue.js';

const QUEUE = 'pulse-recalculation';
const DEADLINE = { timeout: 20_000, interval: 100 };

const fastOptions: PulseRecalculationQueueOptions = {
  delaySeconds: 2,
  retryDelaySeconds: 1,
  pollingIntervalSeconds: 0.5,
};

/** Stands for the use case: it records the jobs that the worker runs. */
class RecordedRuns {
  readonly jobs: PulseRecalculation[] = [];
  onRun: (job: PulseRecalculation) => Promise<void> = async () => {};

  async execute(job: PulseRecalculation): Promise<void> {
    this.jobs.push(job);
    await this.onRun(job);
  }
}

const aJob = (day = '2027-01-11'): PulseRecalculation => ({
  organizationId: newId(),
  projectId: newId(),
  sprintId: newId(),
  day: CalendarDate.parse(day),
});

describe('PgBossPulseRecalculationQueue', () => {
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
    await pool.query('DELETE FROM pgboss.job WHERE name = $1', [QUEUE]);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function startQueue(options: PulseRecalculationQueueOptions = fastOptions) {
    const runs = new RecordedRuns();
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, JobsModule],
      providers: [
        { provide: PulseRecalculationQueue, useClass: PgBossPulseRecalculationQueue },
        { provide: PULSE_RECALCULATION_QUEUE_OPTIONS, useValue: options },
        { provide: RecalculateSprintPulseUseCase, useValue: runs },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    return { queue: app.get(PulseRecalculationQueue), runs };
  }

  const storedJobs = async () => {
    const result = await pool.query<{ delay: number; singleton_key: string | null }>(
      `SELECT singleton_key, EXTRACT(EPOCH FROM start_after - created_on)::float8 AS delay
       FROM pgboss.job WHERE name = $1`,
      [QUEUE],
    );
    return result.rows;
  };
  const whenTheQueueIsEmpty = () =>
    vi.waitFor(async () => expect(await storedJobs()).toEqual([]), DEADLINE);

  it('runs five enqueues of one sprint once, after the delay', async () => {
    const { queue, runs } = await startQueue();
    const job = aJob();

    for (let i = 0; i < 5; i += 1) await queue.enqueue(job);

    const waiting = await storedJobs();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.delay).toBeCloseTo(2, 0);
    expect(runs.jobs).toEqual([]);
    await whenTheQueueIsEmpty();
    expect(runs.jobs).toEqual([job]);
  });

  it('does not put off the run while the changes go on without a pause', async () => {
    const { queue, runs } = await startQueue();
    const job = aJob();
    let enqueued = 0;

    // A delay that started again on every change would never let the job run.
    await vi.waitFor(
      async () => {
        await queue.enqueue(job);
        enqueued += 1;
        expect(runs.jobs.length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 20_000, interval: 250 },
    );

    expect(runs.jobs.length).toBeLessThan(enqueued / 2);
  });

  it('runs two sprints, and two days of one sprint, separately', async () => {
    const { queue, runs } = await startQueue();
    const first = aJob();
    const second = aJob();
    const nextDay = { ...first, day: CalendarDate.parse('2027-01-12') };

    for (const job of [first, second, nextDay]) await queue.enqueue(job);

    await whenTheQueueIsEmpty();
    expect(runs.jobs).toHaveLength(3);
    expect(runs.jobs).toEqual(expect.arrayContaining([first, second, nextDay]));
  });

  it('queues a new job for a change during a run', async () => {
    const { queue, runs } = await startQueue();
    const job = aJob();
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    runs.onRun = () => released;
    await queue.enqueue(job);
    await vi.waitFor(() => expect(runs.jobs).toHaveLength(1), DEADLINE);

    await queue.enqueue(job);
    release();

    await vi.waitFor(() => expect(runs.jobs).toHaveLength(2), DEADLINE);
  });

  it('tries a failed run again and logs the sprint', async () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const { queue, runs } = await startQueue();
    const job = aJob();
    runs.onRun = async () => {
      if (runs.jobs.length === 1) throw new Error('The database is away');
    };

    await queue.enqueue(job);

    await whenTheQueueIsEmpty();
    expect(runs.jobs).toEqual([job, job]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(String(errorLog.mock.calls[0]![0])).toContain(job.sprintId);
  });

  it.each([
    ['a missing day', { organizationId: newId(), projectId: newId(), sprintId: newId() }],
    [
      'a day that does not exist',
      { organizationId: newId(), projectId: newId(), sprintId: newId(), day: '2027-02-30' },
    ],
  ])('drops a job with %s without a retry', async (_name, payload) => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const { runs } = await startQueue();
    const producer = new PgBoss(process.env.DATABASE_URL!);
    producer.on('error', () => {});
    await producer.start();
    try {
      await producer.send(QUEUE, payload);

      await vi.waitFor(() => expect(errorLog).toHaveBeenCalled(), DEADLINE);
      await whenTheQueueIsEmpty();
    } finally {
      await producer.stop();
    }

    expect(runs.jobs).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it('delays by 30 seconds, retries twice and keeps a failed job for a day by default', async () => {
    const boss = new PgBoss(process.env.DATABASE_URL!);
    boss.on('error', () => {});
    await boss.start();
    // The other tests have created the queue with their own short delays.
    if ((await boss.getQueue(QUEUE)) !== null) await boss.deleteQueue(QUEUE);
    await boss.stop();
    const { queue } = await startQueue({});

    await queue.enqueue(aJob());

    expect((await storedJobs())[0]!.delay).toBeCloseTo(30, 0);
    const settings = await pool.query(
      `SELECT policy, retry_limit, retry_delay, deletion_seconds
       FROM pgboss.queue WHERE name = $1`,
      [QUEUE],
    );
    expect(settings.rows).toEqual([
      { policy: 'short', retry_limit: 2, retry_delay: 5, deletion_seconds: 24 * 60 * 60 },
    ]);
  });
});
