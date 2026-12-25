import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { JobScheduler, type ScheduledJob } from './job-scheduler.js';
import { PgBossConnection } from './pg-boss-connection.js';

const RETRY = { retryLimit: 2, retryDelay: 60 };

/** `JobScheduler` on pg-boss: one queue, one schedule and one worker for every job. */
@Injectable()
export class PgBossJobScheduler extends JobScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(PgBossJobScheduler.name);
  private readonly jobs = new Map<string, ScheduledJob>();

  constructor(private readonly connection: PgBossConnection) {
    super();
  }

  register(job: ScheduledJob): void {
    if (this.jobs.has(job.name)) {
      throw new Error(`Scheduled job ${job.name} is registered twice`);
    }
    this.jobs.set(job.name, job);
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.jobs.size === 0) return;
    const boss = await this.connection.started();
    for (const job of this.jobs.values()) {
      // `exclusive` keeps at most one run of the job waiting or active.
      await boss.createQueue(job.name, { policy: 'exclusive', ...RETRY });
      // `once` sends one job after a restart, however many runs the server missed.
      await boss.schedule(job.name, job.cron, null, { missed: 'once' });
      await boss.work(job.name, () => this.runLogged(job));
    }
  }

  private async runLogged(job: ScheduledJob): Promise<void> {
    try {
      await job.run();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Scheduled job ${job.name} failed: ${reason}`);
      // pg-boss retries a job whose handler fails.
      throw error;
    }
  }
}
