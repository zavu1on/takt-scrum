/** A background job that runs on a schedule. */
export interface ScheduledJob {
  /** Unique name of the job. It is also the name of its queue. */
  readonly name: string;
  /** Cron expression in UTC. */
  readonly cron: string;
  /** The work of one run. It must be safe to repeat: a failed run is retried. */
  readonly run: () => Promise<void>;
}

/** Runs jobs on a schedule. A module registers its jobs in `onModuleInit`. */
export abstract class JobScheduler {
  abstract register(job: ScheduledJob): void;
}
