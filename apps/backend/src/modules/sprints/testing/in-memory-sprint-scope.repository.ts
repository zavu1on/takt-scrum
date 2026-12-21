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

  append(change: SprintScopeChange): Promise<void> {
    this.changes.push(change);
    return Promise.resolve();
  }
}
