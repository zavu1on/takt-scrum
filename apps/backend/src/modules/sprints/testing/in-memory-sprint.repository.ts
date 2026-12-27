import {
  type SprintNumberAndName,
  SprintRepository,
} from '../application/ports/sprint.repository.js';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { SprintCommitment, CommitmentEntry } from '../domain/sprint-commitment.js';
import type { SprintCompletion } from '../domain/sprint-completion.js';
import type { Sprint } from '../domain/sprint.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';

/** Fake of the sprint repository that keeps sprints in memory. */
export class InMemorySprintRepository extends SprintRepository {
  private readonly sprints: Sprint[] = [];
  private readonly scopes = new Map<string, readonly CommitmentEntry[]>();
  private readonly completions = new Map<string, { points: number | null; completedAt: Date }>();

  private readonly savedCompletions = new Map<string, SprintCompletion>();

  /** Test helper: records when a stored sprint was completed and with how many points. */
  recordCompletion(sprintId: string, points: number | null, completedAt: Date): void {
    this.completions.set(sprintId, { points, completedAt });
  }

  add(sprint: Sprint): Promise<void> {
    this.sprints.push(sprint);
    return Promise.resolve();
  }

  latestEndDate(projectId: string): Promise<CalendarDate | null> {
    let latest: CalendarDate | null = null;
    for (const sprint of this.inProject(projectId)) {
      if (latest === null || latest.isBefore(sprint.period.end)) {
        latest = sprint.period.end;
      }
    }
    return Promise.resolve(latest);
  }

  listOpen(projectId: string): Promise<Sprint[]> {
    const planned = this.inProject(projectId).filter(
      (sprint) => sprint.status === SprintStatuses.Planned,
    );
    planned.sort((a, b) => {
      const byStart = a.period.start.toString().localeCompare(b.period.start.toString());
      return byStart !== 0 ? byStart : a.number - b.number;
    });
    const active = this.inProject(projectId).filter(
      (sprint) => sprint.status === SprintStatuses.Active,
    );
    return Promise.resolve([...active, ...planned]);
  }

  listActive(projectIds: readonly string[]): Promise<Sprint[]> {
    return Promise.resolve(
      this.sprints.filter(
        (sprint) =>
          sprint.status === SprintStatuses.Active && projectIds.includes(sprint.projectId),
      ),
    );
  }

  listAllActive(): Promise<Sprint[]> {
    return Promise.resolve(
      this.sprints.filter((sprint) => sprint.status === SprintStatuses.Active),
    );
  }

  findRefs(organizationId: string, ids: readonly string[]): Promise<SprintNumberAndName[]> {
    return Promise.resolve(
      this.sprints
        .filter((sprint) => sprint.organizationId === organizationId && ids.includes(sprint.id))
        .map((sprint) => ({ id: sprint.id, number: sprint.number, name: sprint.name.value })),
    );
  }

  listCompleted(projectId: string): Promise<Sprint[]> {
    return Promise.resolve(this.completedNewestFirst(projectId));
  }

  findByNumber(projectId: string, number: number): Promise<Sprint | null> {
    return Promise.resolve(
      this.inProject(projectId).find((sprint) => sprint.number === number) ?? null,
    );
  }

  findInProjectForUpdate(projectId: string, sprintId: string): Promise<Sprint | null> {
    return this.findInProject(projectId, sprintId);
  }

  hasActive(projectId: string): Promise<boolean> {
    return Promise.resolve(
      this.inProject(projectId).some((sprint) => sprint.status === SprintStatuses.Active),
    );
  }

  saveStart(sprint: Sprint, commitment: SprintCommitment): Promise<void> {
    this.scopes.set(sprint.id, commitment.entries);
    return Promise.resolve();
  }

  /** Test helper: the scope records that `saveStart` stored for a sprint. */
  scopeOf(sprintId: string): readonly CommitmentEntry[] {
    return this.scopes.get(sprintId) ?? [];
  }

  saveCompletion(sprint: Sprint, completion: SprintCompletion): Promise<void> {
    this.savedCompletions.set(sprint.id, completion);
    this.recordCompletion(sprint.id, sprint.completedPoints, sprint.completedAt!);
    return Promise.resolve();
  }

  /** Test helper: the result that `saveCompletion` stored for a sprint, or null. */
  completionOf(sprintId: string): SprintCompletion | null {
    return this.savedCompletions.get(sprintId) ?? null;
  }

  findInProject(projectId: string, sprintId: string): Promise<Sprint | null> {
    return Promise.resolve(
      this.inProject(projectId).find((sprint) => sprint.id === sprintId) ?? null,
    );
  }

  recentCompletedPoints(projectId: string, limit: number): Promise<(number | null)[]> {
    return Promise.resolve(
      this.completedNewestFirst(projectId)
        .slice(0, limit)
        .map((sprint) => this.completions.get(sprint.id)?.points ?? null),
    );
  }

  /** @returns the highest number in the project, or 0 */
  highestNumber(projectId: string): number {
    return Math.max(0, ...this.inProject(projectId).map((sprint) => sprint.number));
  }

  /** The order of both reads of completed sprints: by completion time, the latest first, then by number. */
  private completedNewestFirst(projectId: string): Sprint[] {
    const completedAt = (sprint: Sprint) =>
      (this.completions.get(sprint.id)?.completedAt ?? sprint.completedAt)?.getTime() ?? -Infinity;
    return this.inProject(projectId)
      .filter((sprint) => sprint.status === SprintStatuses.Completed)
      .sort((a, b) => {
        const byDate = completedAt(b) - completedAt(a);
        // Two missing times give NaN, so the number decides then.
        return byDate !== 0 && !Number.isNaN(byDate) ? byDate : b.number - a.number;
      });
  }

  private inProject(projectId: string): Sprint[] {
    return this.sprints.filter((sprint) => sprint.projectId === projectId);
  }
}
