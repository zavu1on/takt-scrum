import {
  type ActiveSprintView,
  BacklogSprints,
  type BacklogVelocity,
  type OpenSprintView,
  type SprintSummaryView,
} from '../application/ports/backlog-sprints.js';

/** Fake of the sprints port: remembers the sprints and velocities set for a project. */
export class FakeBacklogSprints extends BacklogSprints {
  private readonly byProject = new Map<string, OpenSprintView[]>();
  private readonly velocities = new Map<string, BacklogVelocity>();

  /** Adds sprints of any status; only the active and planned ones are listed as open. */
  add(projectId: string, ...sprints: OpenSprintView[]): void {
    this.byProject.set(projectId, [...(this.byProject.get(projectId) ?? []), ...sprints]);
  }

  /** Changes the status of a stored sprint, as starting it would. */
  setStatus(projectId: string, sprintId: string, status: string): void {
    this.byProject.set(
      projectId,
      (this.byProject.get(projectId) ?? []).map((sprint) =>
        sprint.id === sprintId ? { ...sprint, status } : sprint,
      ),
    );
  }

  setVelocity(projectId: string, velocity: BacklogVelocity): void {
    this.velocities.set(projectId, velocity);
  }

  openSprints(projectId: string): Promise<OpenSprintView[]> {
    const open = (this.byProject.get(projectId) ?? []).filter(
      (sprint) => sprint.status === 'planned' || sprint.status === 'active',
    );
    return Promise.resolve([
      ...open.filter((sprint) => sprint.status === 'active'),
      ...open.filter((sprint) => sprint.status === 'planned'),
    ]);
  }

  activeSprints(projectIds: readonly string[]): Promise<ActiveSprintView[]> {
    return Promise.resolve(
      projectIds.flatMap((projectId) =>
        (this.byProject.get(projectId) ?? [])
          .filter((sprint) => sprint.status === 'active')
          .map(({ id, number, name }) => ({ id, number, name })),
      ),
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

  velocity(projectId: string): Promise<BacklogVelocity> {
    return Promise.resolve(this.velocities.get(projectId) ?? { average: null, sprintCount: 0 });
  }
}
