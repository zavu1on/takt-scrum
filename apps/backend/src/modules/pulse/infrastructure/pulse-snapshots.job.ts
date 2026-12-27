import { Injectable, Logger } from '@nestjs/common';
import { TakePulseSnapshotsUseCase } from '../application/use-cases/take-pulse-snapshots.use-case.js';

/** One run of the job `pulse-snapshots`. It logs the sprints whose snapshot failed. */
@Injectable()
export class PulseSnapshotsJob {
  private readonly logger = new Logger(PulseSnapshotsJob.name);

  constructor(private readonly takeSnapshots: TakePulseSnapshotsUseCase) {}

  async run(): Promise<void> {
    const { failures } = await this.takeSnapshots.execute();
    // The job does not fail: the next run takes the missing snapshots anyway.
    for (const { sprintId, error } of failures) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Pulse snapshot of sprint ${sprintId} failed: ${reason}`);
    }
  }
}
