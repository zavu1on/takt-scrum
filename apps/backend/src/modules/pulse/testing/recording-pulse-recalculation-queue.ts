import {
  type PulseRecalculation,
  PulseRecalculationQueue,
} from '../application/ports/pulse-recalculation-queue.js';

/** Keeps every job, without any delay or merging. A test runs the jobs itself. */
export class RecordingPulseRecalculationQueue extends PulseRecalculationQueue {
  jobs: PulseRecalculation[] = [];

  async enqueue(recalculation: PulseRecalculation): Promise<void> {
    this.jobs.push(recalculation);
  }

  /** Test helper: removes the jobs of the sprint from the queue. @returns them */
  take(sprintId: string): PulseRecalculation[] {
    const taken = this.jobs.filter((job) => job.sprintId === sprintId);
    this.jobs = this.jobs.filter((job) => job.sprintId !== sprintId);
    return taken;
  }
}
