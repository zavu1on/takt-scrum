import { type MyIssueView, MyIssuesQuery } from '../application/ports/my-issues.query.js';

/** Fake of the "My issues" read model. It holds only open issues. */
export class InMemoryMyIssuesQuery extends MyIssuesQuery {
  private readonly rows: { organizationId: string; userId: string; view: MyIssueView }[] = [];

  /** Test helper: stores an open issue assigned to the user. */
  add(organizationId: string, userId: string, view: MyIssueView): void {
    this.rows.push({ organizationId, userId, view });
  }

  openAssignedTo(
    organizationId: string,
    projectIds: readonly string[],
    userId: string,
  ): Promise<MyIssueView[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (row) =>
            row.organizationId === organizationId &&
            row.userId === userId &&
            projectIds.includes(row.view.projectId),
        )
        .map((row) => row.view),
    );
  }
}
