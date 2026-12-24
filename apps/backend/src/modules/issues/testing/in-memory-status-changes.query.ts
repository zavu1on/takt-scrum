import {
  type StatusChange,
  StatusChangesQuery,
} from '../application/ports/status-changes.query.js';

/** Fake of the status changes read model. It holds only changes of not deleted issues. */
export class InMemoryStatusChangesQuery extends StatusChangesQuery {
  private readonly rows: { projectId: string; actorUserId: string; change: StatusChange }[] = [];

  /** Test helper: stores a status change. */
  add(projectId: string, actorUserId: string, change: StatusChange): void {
    this.rows.push({ projectId, actorUserId, change });
  }

  byActor(projectId: string, actorUserId: string, from: Date, to: Date): Promise<StatusChange[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (row) =>
            row.projectId === projectId &&
            row.actorUserId === actorUserId &&
            row.change.occurredAt >= from &&
            row.change.occurredAt < to,
        )
        .map((row) => row.change),
    );
  }
}
