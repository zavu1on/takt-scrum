import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { z } from 'zod';
import { PgBossConnection } from '../../../jobs/pg-boss-connection.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  type PulseRecalculation,
  PulseRecalculationQueue,
} from '../application/ports/pulse-recalculation-queue.js';
import { RecalculateSprintPulseUseCase } from '../application/use-cases/recalculate-sprint-pulse.use-case.js';

const QUEUE_NAME = 'pulse-recalculation';

const jobSchema = z.object({
  organizationId: z.uuid(),
  projectId: z.uuid(),
  sprintId: z.uuid(),
  // `z.iso.date` refuses a day that does not exist, so `CalendarDate.parse` cannot fail.
  day: z.iso.date().transform((day) => CalendarDate.parse(day)),
});

export const PULSE_RECALCULATION_QUEUE_OPTIONS = Symbol('PULSE_RECALCULATION_QUEUE_OPTIONS');

export interface PulseRecalculationQueueOptions {
  /** Counted from the first change that waits; later changes do not move it. */
  delaySeconds?: number;
  retryLimit?: number;
  retryDelaySeconds?: number;
  failedRetentionSeconds?: number;
  pollingIntervalSeconds?: number;
  workerConcurrency?: number;
}

const DEFAULT_OPTIONS: Required<PulseRecalculationQueueOptions> = {
  delaySeconds: 30,
  retryLimit: 2,
  retryDelaySeconds: 5,
  failedRetentionSeconds: 24 * 60 * 60,
  pollingIntervalSeconds: 1,
  workerConcurrency: 2,
};

/** `PulseRecalculationQueue` on pg-boss. The same class runs the worker. */
@Injectable()
export class PgBossPulseRecalculationQueue
  extends PulseRecalculationQueue
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(PgBossPulseRecalculationQueue.name);
  private readonly options: Required<PulseRecalculationQueueOptions>;

  constructor(
    private readonly connection: PgBossConnection,
    private readonly recalculate: RecalculateSprintPulseUseCase,
    @Inject(PULSE_RECALCULATION_QUEUE_OPTIONS) options: PulseRecalculationQueueOptions,
  ) {
    super();
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  async onApplicationBootstrap(): Promise<void> {
    const boss = await this.connection.started();
    // `short` keeps at most one waiting job per singleton key, so a series of changes is one run.
    await boss.createQueue(QUEUE_NAME, {
      policy: 'short',
      retryLimit: this.options.retryLimit,
      retryDelay: this.options.retryDelaySeconds,
      // Only failed jobs stay here: the worker deletes a finished job at once.
      deleteAfterSeconds: this.options.failedRetentionSeconds,
    });
    await boss.work(
      QUEUE_NAME,
      {
        pollingIntervalSeconds: this.options.pollingIntervalSeconds,
        localConcurrency: this.options.workerConcurrency,
      },
      async ([job]) => {
        if (job === undefined) return;
        await this.handle(job.id, job.data);
      },
    );
  }

  async enqueue({ organizationId, projectId, sprintId, day }: PulseRecalculation): Promise<void> {
    const boss = await this.connection.started();
    await boss.send(
      QUEUE_NAME,
      { organizationId, projectId, sprintId, day: day.toString() },
      // The day is a part of the key: a change after midnight must not wait for yesterday's job.
      { singletonKey: `${sprintId}:${day.toString()}`, startAfter: this.options.delaySeconds },
    );
  }

  private async handle(jobId: string, data: unknown): Promise<void> {
    const boss = await this.connection.started();
    const job = jobSchema.safeParse(data);
    if (!job.success) {
      // Retrying cannot fix a broken payload, so the job is dropped.
      this.logger.error(`Pulse recalculation job ${jobId} has an invalid payload and is dropped`);
      await boss.deleteJob(QUEUE_NAME, jobId);
      return;
    }
    try {
      await this.recalculate.execute(job.data);
    } catch (error) {
      this.logger.error(
        `Pulse recalculation failed: sprintId=${job.data.sprintId} jobId=${jobId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
    await boss.deleteJob(QUEUE_NAME, jobId);
  }
}
