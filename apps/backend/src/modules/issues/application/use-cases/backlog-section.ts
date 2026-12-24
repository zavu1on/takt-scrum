import type { OpenSprintView } from '../ports/backlog-sprints.js';
import type { BacklogIssueView } from '../ports/backlog.query.js';

export enum BacklogSectionKinds {
  Sprint = 'sprint',
  Backlog = 'backlog',
}

/** An issue of the backlog without the readiness facts, with the Definition of Ready result. */
export type BacklogSectionIssue = Omit<
  BacklogIssueView,
  'hasDescription' | 'acceptanceCriteriaCount' | 'sprintId'
> & {
  ready: boolean;
};

/** An open (active or planned) sprint with its issues. */
export interface SprintBacklogSection {
  kind: BacklogSectionKinds.Sprint;
  sprint: OpenSprintView;
  issues: BacklogSectionIssue[];
}

/** The issues of the project that are not in a sprint. */
export interface ProductBacklogSection {
  kind: BacklogSectionKinds.Backlog;
  issues: BacklogSectionIssue[];
}

export type BacklogSection = SprintBacklogSection | ProductBacklogSection;
