/** What a check-in needs to know about a sprint. */
export interface CheckInSprint {
  id: string;
  isActive: boolean;
}

export interface ProjectCheckInSprint extends CheckInSprint {
  projectId: string;
}

/** Sprints of the sprints context. */
export abstract class CheckInSprints {
  /** @returns the sprint, or null when the project has no such sprint */
  abstract find(projectId: string, sprintId: string): Promise<CheckInSprint | null>;

  /** @returns the active sprints of the listed projects, in no particular order */
  abstract listActive(projectIds: readonly string[]): Promise<ProjectCheckInSprint[]>;
}
