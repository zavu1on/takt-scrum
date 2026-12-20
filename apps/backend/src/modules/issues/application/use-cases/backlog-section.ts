import type { BacklogIssueView } from '../ports/backlog.query.js';

export enum BacklogSectionKinds {
  Backlog = 'backlog',
}

/** An issue of the backlog without the readiness facts, with the Definition of Ready result. */
export type BacklogSectionIssue = Omit<
  BacklogIssueView,
  'hasDescription' | 'acceptanceCriteriaCount'
> & {
  ready: boolean;
};

export interface BacklogSection {
  kind: BacklogSectionKinds;
  issues: BacklogSectionIssue[];
}
