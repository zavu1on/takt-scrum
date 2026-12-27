import { JobScheduler, type ScheduledJob } from '../job-scheduler.js';

/** `JobScheduler` for tests: nothing runs on time, a test runs a job by its name. */
export class ManualJobScheduler extends JobScheduler {
  private readonly jobs = new Map<string, ScheduledJob>();

  register(job: ScheduledJob): void {
    if (this.jobs.has(job.name)) {
      throw new Error(`Scheduled job ${job.name} is registered twice`);
    }
    this.jobs.set(job.name, job);
  }

  /**
   * Runs the job in the async context of the caller, so `ServerClock.runAt` applies to it.
   * @throws the error of the job, or an error when no job has the name
   */
  async run(name: string): Promise<void> {
    const job = this.jobs.get(name);
    if (job === undefined) throw new Error(`No scheduled job ${name}`);
    await job.run();
  }
}
