import type { IssueTypes } from '../../domain/issue-enums.js';

export interface IssueSearchHit {
  id: string;
  number: number;
  type: IssueTypes;
  title: string;
  projectKey: string;
  projectName: string;
}

/** Read model of the issue search across the projects of one organization. */
export abstract class IssueSearchQuery {
  /**
   * @param text part of a title or of a key `KEY-N`; case is ignored, `%` and `_` match themselves
   * @returns at most `limit` issues that are not deleted: the exact key first, then the most recently changed
   */
  abstract search(organizationId: string, text: string, limit: number): Promise<IssueSearchHit[]>;
}
