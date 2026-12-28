/** An open (active or planned) sprint as the backlog shows it; the dates are calendar days (`YYYY-MM-DD`). */
export interface OpenSprintView {
  id: string;
  number: number;
  name: string;
  status: string;
  goal: string | null;
  committedPoints: number | null;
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

/** The active sprint of a project as "My issues" names it. */
export interface ActiveSprintView {
  id: string;
  number: number;
  name: string;
}

/** The average velocity of a project and the number of completed sprints in it. */
export interface BacklogVelocity {
  /** `null` when no sprint is completed. */
  average: number | null;
  sprintCount: number;
}

/** The sprints of a project, read from the sprints context. */
export abstract class BacklogSprints {
  /** @returns the open sprints of the project in the order the backlog shows them, the active one first */
  abstract openSprints(projectId: string): Promise<OpenSprintView[]>;

  /** @returns the active sprints of the listed projects */
  abstract activeSprints(projectIds: readonly string[]): Promise<ActiveSprintView[]>;

  /** @returns the sprint of the project, or `null` when the project has no such sprint */
  abstract findSprint(projectId: string, sprintId: string): Promise<SprintSummaryView | null>;

  abstract velocity(projectId: string): Promise<BacklogVelocity>;
}
