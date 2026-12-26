import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { SprintCommitment } from '../../domain/sprint-commitment.js';
import type { SprintCompletion } from '../../domain/sprint-completion.js';
import type { Sprint } from '../../domain/sprint.js';

/** What another context shows about a sprint. */
export interface SprintNumberAndName {
  id: string;
  number: number;
  name: string;
}

/** Stores sprints. */
export abstract class SprintRepository {
  abstract add(sprint: Sprint): Promise<void>;

  /** @returns the latest end date among the sprints of the project, or null when it has none */
  abstract latestEndDate(projectId: string): Promise<CalendarDate | null>;

  /**
   * @returns the planned and the active sprints of the project: the active one first, then the
   * planned ones ordered by start date and then by number
   */
  abstract listOpen(projectId: string): Promise<Sprint[]>;

  /**
   * @returns the completed sprints of the project, the latest completed one first; sprints with the
   * same completion time go by number, the higher one first
   */
  abstract listCompleted(projectId: string): Promise<Sprint[]>;

  /** @returns the active sprints of the listed projects, in no particular order */
  abstract listActive(projectIds: readonly string[]): Promise<Sprint[]>;

  /** @returns the active sprints of all organizations, in no particular order */
  abstract listAllActive(): Promise<Sprint[]>;

  /** @returns the number and the current name of each listed sprint of the organization */
  abstract findRefs(organizationId: string, ids: readonly string[]): Promise<SprintNumberAndName[]>;

  /** @returns the sprint when it belongs to the project, or null for an unknown id, a malformed id or another project */
  abstract findInProject(projectId: string, sprintId: string): Promise<Sprint | null>;

  /** @returns the sprint of the project with the number, or null when the project has none */
  abstract findByNumber(projectId: string, number: number): Promise<Sprint | null>;

  /**
   * Like `findInProject`, and locks the row until the end of the transaction.
   * @returns the sprint, or null for an unknown id, a malformed id or another project
   */
  abstract findInProjectForUpdate(projectId: string, sprintId: string): Promise<Sprint | null>;

  /** @returns true when the project has an active sprint */
  abstract hasActive(projectId: string): Promise<boolean>;

  /**
   * Stores the status, goal, period, start time and committed points of a sprint that has started,
   * and the scope records of its commitment.
   * @throws ActiveSprintExistsError when another sprint of the project is active in the database
   */
  abstract saveStart(sprint: Sprint, commitment: SprintCommitment): Promise<void>;

  /**
   * Stores the status, completion time and completed points of a sprint that has been completed,
   * and the outcome of the scope records that are not removed. The removal time stays empty,
   * because the issues did not leave the scope. The scope log is not written.
   */
  abstract saveCompletion(sprint: Sprint, completion: SprintCompletion): Promise<void>;

  /**
   * @returns completed points of the latest completed sprints of the project, newest first, at most `limit`;
   * `null` stands for a sprint that finished without completed points
   */
  abstract recentCompletedPoints(projectId: string, limit: number): Promise<(number | null)[]>;
}
