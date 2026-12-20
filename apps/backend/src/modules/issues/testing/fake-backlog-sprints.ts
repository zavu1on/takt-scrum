import { BacklogSprints, type PlannedSprintView } from '../application/ports/backlog-sprints.js';

/** Fake of the planned sprints port: returns the sprints added for a project in their order. */
export class FakeBacklogSprints extends BacklogSprints {
  private readonly byProject = new Map<string, PlannedSprintView[]>();

  add(projectId: string, ...sprints: PlannedSprintView[]): void {
    this.byProject.set(projectId, [...(this.byProject.get(projectId) ?? []), ...sprints]);
  }

  plannedSprints(projectId: string): Promise<PlannedSprintView[]> {
    return Promise.resolve([...(this.byProject.get(projectId) ?? [])]);
  }
}
