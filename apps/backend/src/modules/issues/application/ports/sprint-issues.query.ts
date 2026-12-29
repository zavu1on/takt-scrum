import type { IssueStatuses } from '../../domain/issue-enums.js';
import type { IssueWorkHistoryFacts } from '../../domain/issue-work-history.js';

/** An issue of a sprint as the progress of the sprint needs it. */
export interface SprintProgressView {
  storyPoints: number | null;
  done: boolean;
}

/** An issue of a sprint as the Pulse of the sprint needs it. */
export interface SprintWorkView {
  id: string;
  number: number;
  title: string;
  storyPoints: number | null;
  status: IssueStatuses;
  assigneeId: string | null;
  blocked: boolean;
  statusChangedAt: Date;
}

/** An issue as the scope log names it. */
export interface SprintIssueRefView {
  id: string;
  number: number;
  title: string;
  deleted: boolean;
}

/** The status of an issue over time, seen as done or not done. */
export interface SprintStatusHistoryView {
  issueId: string;
  done: boolean;
  /** From the oldest to the newest. */
  changes: { at: Date; wasDone: boolean; isDone: boolean }[];
}

/** An issue with everything that happened to its status and its block. */
export interface SprintWorkHistoryView extends IssueWorkHistoryFacts {
  id: string;
  number: number;
  title: string;
  deleted: boolean;
}

/** Read model of issues for the page and the reports of a sprint. Takes no locks. */
export abstract class SprintIssuesQuery {
  /** @returns the issues that are in the sprint now and are not deleted, in no particular order */
  abstract progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]>;

  /** @returns the issues that are in the sprint now and are not deleted, in no particular order */
  abstract workIssues(projectId: string, sprintId: string): Promise<SprintWorkView[]>;

  /** @returns the issues of the project with the ids, deleted ones too, in no particular order */
  abstract issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]>;

  /** @returns the issues of the project with the ids, deleted ones too, in no particular order */
  abstract statusHistories(
    projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintStatusHistoryView[]>;

  /**
   * @returns the issues of the project with the ids, deleted ones too, in no particular order.
   * Events of the same time keep the order in which they were written.
   */
  abstract workHistories(
    projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintWorkHistoryView[]>;
}
