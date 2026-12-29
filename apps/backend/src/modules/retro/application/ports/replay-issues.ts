import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import type { ReplayStay } from './replay-sprints.js';

export interface ReplayIssuesRequest {
  projectId: string;
  stays: readonly ReplayStay[];
  calendar: WorkingCalendar;
}

export interface ReplayIssue {
  number: number;
  title: string;
  deleted: boolean;
}

export interface ReplayStuckIssues {
  stalled: {
    total: number;
    issues: (ReplayIssue & { aging: { days: number; level: string } })[];
  };
  blocked: { total: number; issues: (ReplayIssue & { days: number })[] };
}

/** Reads how the issues of a sprint moved, through the issues context. */
export abstract class ReplayIssues {
  /** The limit of working days without a status change that makes an issue stalled. */
  abstract readonly quietDays: number;

  /** @returns the issues that stalled or were blocked during their stays, with the numbers of all */
  abstract stuck(request: ReplayIssuesRequest): Promise<ReplayStuckIssues>;
}
