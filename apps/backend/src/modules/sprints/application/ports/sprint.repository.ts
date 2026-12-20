import type { CalendarDate } from '../../domain/calendar-date.js';
import type { Sprint } from '../../domain/sprint.js';

/** Stores sprints. */
export abstract class SprintRepository {
  abstract add(sprint: Sprint): Promise<void>;

  /** @returns the latest end date among the sprints of the project, or null when it has none */
  abstract latestEndDate(projectId: string): Promise<CalendarDate | null>;

  /** @returns the planned sprints of the project ordered by start date and then by number */
  abstract listPlanned(projectId: string): Promise<Sprint[]>;

  /** @returns the sprint when it belongs to the project, or null for an unknown id, a malformed id or another project */
  abstract findInProject(projectId: string, sprintId: string): Promise<Sprint | null>;

  /**
   * @returns completed points of the latest completed sprints of the project, newest first, at most `limit`;
   * `null` stands for a sprint that finished without completed points
   */
  abstract recentCompletedPoints(projectId: string, limit: number): Promise<(number | null)[]>;
}
