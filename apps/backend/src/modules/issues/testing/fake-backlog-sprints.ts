import {
  BacklogSprints,
  type PlannedSprintView,
  type SprintSummaryView,
} from '../application/ports/backlog-sprints.js';

/** Fake of the sprints port: remembers the sprints and velocities set for a project. */
export class FakeBacklogSprints extends BacklogSprints {
  private readonly byProject = new Map<string, PlannedSprintView[]>();
  private readonly velocities = new Map<string, number>();

  /** Adds sprints of any status; only the planned ones are listed as planned. */
  add(projectId: string, ...sprints: PlannedSprintView[]): void {
    this.byProject.set(projectId, [...(this.byProject.get(projectId) ?? []), ...sprints]);
  }

  setVelocity(projectId: string, velocity: number): void {
    this.velocities.set(projectId, velocity);
  }

  plannedSprints(projectId: string): Promise<PlannedSprintView[]> {
    return Promise.resolve(
      (this.byProject.get(projectId) ?? []).filter((sprint) => sprint.status === 'planned'),
    );
  }

  findSprint(projectId: string, sprintId: string): Promise<SprintSummaryView | null> {
    const sprint = (this.byProject.get(projectId) ?? []).find(({ id }) => id === sprintId);
    return Promise.resolve(
      sprint === undefined
        ? null
        : { id: sprint.id, number: sprint.number, name: sprint.name, status: sprint.status },
    );
  }

  velocity(projectId: string): Promise<number | null> {
    return Promise.resolve(this.velocities.get(projectId) ?? null);
  }
}
