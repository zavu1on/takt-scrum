import { type PulseIssuesRequest, PulseIssues } from '../application/ports/pulse-issues.js';
import type { PulseIssue } from '../domain/pulse-issue.js';

/** Keeps the issues with their stale flag, so the calendar and the day do not change them. */
export class InMemoryPulseIssues extends PulseIssues {
  readonly quietDays = 2;
  private readonly issues = new Map<string, PulseIssue[]>();

  put(sprintId: string, issues: PulseIssue[]): void {
    this.issues.set(sprintId, issues);
  }

  async list({ sprintId }: PulseIssuesRequest): Promise<PulseIssue[]> {
    return this.issues.get(sprintId) ?? [];
  }
}
