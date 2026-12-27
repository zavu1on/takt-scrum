import {
  type ActivePulseSprint,
  type PulseSprint,
  type PulseSprintScope,
  PulseSprints,
} from '../application/ports/pulse-sprints.js';

export class InMemoryPulseSprints extends PulseSprints {
  private readonly sprints = new Map<
    string,
    { projectId: string; organizationId: string; sprint: PulseSprint }
  >();
  private readonly scopes = new Map<string, PulseSprintScope>();

  add(
    projectId: string,
    sprint: PulseSprint,
    scope?: PulseSprintScope,
    organizationId = 'org-1',
  ): void {
    this.sprints.set(sprint.id, { projectId, organizationId, sprint });
    if (scope !== undefined) this.scopes.set(sprint.id, scope);
  }

  async find(projectId: string, sprintId: string): Promise<PulseSprint | null> {
    const found = this.sprints.get(sprintId);
    return found?.projectId === projectId ? found.sprint : null;
  }

  async listActive(): Promise<ActivePulseSprint[]> {
    return [...this.sprints.values()]
      .filter(({ sprint }) => sprint.isActive)
      .map(({ sprint, projectId, organizationId }) => ({ ...sprint, projectId, organizationId }));
  }

  async scope(sprintId: string): Promise<PulseSprintScope> {
    return this.scopes.get(sprintId) ?? { log: [], committedIssueCount: 0 };
  }
}
