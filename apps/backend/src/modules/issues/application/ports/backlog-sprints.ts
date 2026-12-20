/** A planned sprint as the backlog shows it; the dates are calendar days (`YYYY-MM-DD`). */
export interface PlannedSprintView {
  id: string;
  number: number;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
}

/** A sprint of a project with the facts that other contexts need. */
export interface SprintSummaryView {
  id: string;
  number: number;
  name: string;
  status: string;
}

/** The sprints of a project, read from the sprints context. */
export abstract class BacklogSprints {
  /** @returns the planned sprints of the project in the order the backlog shows them */
  abstract plannedSprints(projectId: string): Promise<PlannedSprintView[]>;

  /** @returns the sprint of the project, or `null` when the project has no such sprint */
  abstract findSprint(projectId: string, sprintId: string): Promise<SprintSummaryView | null>;

  /** @returns the average velocity of the project, or `null` when no sprint is completed */
  abstract velocity(projectId: string): Promise<number | null>;
}
