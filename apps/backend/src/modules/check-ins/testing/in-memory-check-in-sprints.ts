import {
  CheckInSprints,
  type CheckInSprint,
  type ProjectCheckInSprint,
} from '../application/ports/check-in-sprints.js';

export class InMemoryCheckInSprints extends CheckInSprints {
  private readonly sprints: { projectId: string; sprint: CheckInSprint }[] = [];

  add(projectId: string, sprint: CheckInSprint): void {
    this.sprints.push({ projectId, sprint });
  }

  async find(projectId: string, sprintId: string): Promise<CheckInSprint | null> {
    const entry = this.sprints.find(
      (candidate) => candidate.projectId === projectId && candidate.sprint.id === sprintId,
    );
    return entry?.sprint ?? null;
  }

  async listActive(projectIds: readonly string[]): Promise<ProjectCheckInSprint[]> {
    return this.sprints
      .filter((entry) => projectIds.includes(entry.projectId) && entry.sprint.isActive)
      .map(({ projectId, sprint }) => ({ ...sprint, projectId }));
  }
}
