/** What a notification shows about its issue. */
export interface IssueRef {
  id: string;
  number: number;
  title: string;
}

/** The current numbers and titles of issues. Deleted issues are never returned. */
export abstract class IssueRefs {
  abstract findByIds(organizationId: string, ids: readonly string[]): Promise<IssueRef[]>;
}
