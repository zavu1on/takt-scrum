/** A planned sprint as the backlog shows it; the dates are calendar days (`YYYY-MM-DD`). */
export interface PlannedSprintView {
  id: string;
  number: number;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
}

/** The planned sprints of a project, read from the sprints context. */
export abstract class BacklogSprints {
  /** @returns the planned sprints of the project in the order the backlog shows them */
  abstract plannedSprints(projectId: string): Promise<PlannedSprintView[]>;
}
