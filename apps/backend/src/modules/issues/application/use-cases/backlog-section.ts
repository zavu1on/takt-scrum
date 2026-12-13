import type { BacklogIssueView } from '../ports/backlog.query.js';

export enum BacklogSectionKinds {
  Backlog = 'backlog',
}

export interface BacklogSection {
  kind: BacklogSectionKinds;
  issues: BacklogIssueView[];
}
