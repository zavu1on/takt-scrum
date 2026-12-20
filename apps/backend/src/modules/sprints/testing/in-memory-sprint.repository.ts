import { SprintRepository } from '../application/ports/sprint.repository.js';
import type { CalendarDate } from '../domain/calendar-date.js';
import type { Sprint } from '../domain/sprint.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';

/** Fake of the sprint repository that keeps sprints in memory. */
export class InMemorySprintRepository extends SprintRepository {
  private readonly sprints: Sprint[] = [];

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

  listPlanned(projectId: string): Promise<Sprint[]> {
    const planned = this.inProject(projectId).filter(
      (sprint) => sprint.status === SprintStatuses.Planned,
    );
    planned.sort((a, b) => {
      const byStart = a.period.start.toString().localeCompare(b.period.start.toString());
      return byStart !== 0 ? byStart : a.number - b.number;
    });
    return Promise.resolve(planned);
  }

  /** @returns the highest number in the project, or 0 */
  highestNumber(projectId: string): number {
    return Math.max(0, ...this.inProject(projectId).map((sprint) => sprint.number));
  }

  private inProject(projectId: string): Sprint[] {
    return this.sprints.filter((sprint) => sprint.projectId === projectId);
  }
}
