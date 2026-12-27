import type { SprintScopeChange } from '../../domain/sprint-scope-change.js';
import type { SprintScopeItem } from '../../domain/sprint-scope-item.js';

/** Stores the scope records of sprints and the log of their changes. */
export abstract class SprintScopeRepository {
  /** @returns the record of the issue in the sprint, or null when the issue never was in it */
  abstract find(sprintId: string, issueId: string): Promise<SprintScopeItem | null>;

  /** Inserts a new record, or updates `removed_at` and `outcome` of the stored one. */
  abstract save(item: SprintScopeItem): Promise<void>;

  /** @returns every record of the sprint, of removed issues too, in no particular order */
  abstract listItems(sprintId: string): Promise<SprintScopeItem[]>;

  /** @returns the log of the sprint from the newest entry to the oldest */
  abstract listChanges(sprintId: string): Promise<SprintScopeChange[]>;

  /**
   * @returns the number of issues in the commitment of the start; an issue removed later still counts
   */
  abstract countCommitted(sprintId: string): Promise<number>;

  /** Adds an entry to the scope log. */
  abstract append(change: SprintScopeChange): Promise<void>;
}
