import {
  ReplayConfidence,
  type ReplayConfidenceDay,
  type ReplayConfidenceRequest,
} from '../application/ports/replay-confidence.js';

/** Fake of the confidence trends. A sprint without a set trend has no check-ins. */
export class InMemoryReplayConfidence extends ReplayConfidence {
  readonly requests: ReplayConfidenceRequest[] = [];
  private readonly trends = new Map<string, ReplayConfidenceDay[]>();

  set(sprintId: string, trend: ReplayConfidenceDay[]): void {
    this.trends.set(sprintId, trend);
  }

  ofCompleted(request: ReplayConfidenceRequest): Promise<ReplayConfidenceDay[]> {
    this.requests.push(request);
    return Promise.resolve(this.trends.get(request.sprintId) ?? []);
  }
}
