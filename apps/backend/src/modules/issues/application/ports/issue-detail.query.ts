import type { IssueRef } from '../../domain/issue-ref.js';
import type { IssueBlockerView } from './backlog.query.js';
import type { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';

export interface IssueDetailEpicView {
  id: string;
  number: number;
  title: string;
}

export interface IssueDetailLabelView {
  id: string;
  name: string;
  color: string;
}

/** An issue as the card shows it, before the names of its users are added. */
export interface IssueDetailView {
  id: string;
  number: number;
  type: IssueTypes;
  title: string;
  status: IssueStatuses;
  priority: IssuePriorities;
  storyPoints: number | null;
  /** The rich text document, or `null` when the issue has no description. */
  description: unknown;
  acceptanceCriteria: { text: string; done: boolean }[];
  reporterId: string;
  assigneeId: string | null;
  sprintId: string | null;
  epic: IssueDetailEpicView | null;
  blocker: IssueBlockerView | null;
  /** Ordered by name without regard to case. */
  labels: IssueDetailLabelView[];
  createdAt: Date;
  updatedAt: Date;
}

/** Read model of the issue card. */
export abstract class IssueDetailQuery {
  /** @returns the issue of the project, or `null` when the project has none with this reference */
  abstract find(projectId: string, ref: IssueRef): Promise<IssueDetailView | null>;
}
