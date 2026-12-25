import { SprintScopeRepository } from '../application/ports/sprint-scope.repository.js';
import type { SprintScopeChange } from '../domain/sprint-scope-change.js';
import type { SprintScopeItem } from '../domain/sprint-scope-item.js';

/** Fake of the scope repository that keeps the records and the log in memory. */
export class InMemorySprintScopeRepository extends SprintScopeRepository {
  readonly items: SprintScopeItem[] = [];
  readonly changes: SprintScopeChange[] = [];

  find(sprintId: string, issueId: string): Promise<SprintScopeItem | null> {
    return Promise.resolve(
      this.items.find((item) => item.sprintId === sprintId && item.issueId === issueId) ?? null,
    );
  }

  save(item: SprintScopeItem): Promise<void> {
    const index = this.items.findIndex(
      (stored) => stored.sprintId === item.sprintId && stored.issueId === item.issueId,
    );
    if (index === -1) {
      this.items.push(item);
    } else {
      this.items[index] = item;
    }
    return Promise.resolve();
  }

  listChanges(sprintId: string): Promise<SprintScopeChange[]> {
    const found = this.changes.filter((change) => change.sprintId === sprintId);
    found.sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime() || b.id.localeCompare(a.id),
    );
    return Promise.resolve(found);
  }

  countCommitted(sprintId: string): Promise<number> {
    return Promise.resolve(
      this.items.filter((item) => item.sprintId === sprintId && item.committed).length,
    );
  }

  append(change: SprintScopeChange): Promise<void> {
    this.changes.push(change);
    return Promise.resolve();
  }
}
