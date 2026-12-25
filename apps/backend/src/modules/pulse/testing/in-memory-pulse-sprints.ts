import {
  type PulseSprint,
  type PulseSprintScope,
  PulseSprints,
} from '../application/ports/pulse-sprints.js';

export class InMemoryPulseSprints extends PulseSprints {
  private readonly sprints = new Map<string, { projectId: string; sprint: PulseSprint }>();
  private readonly scopes = new Map<string, PulseSprintScope>();

  add(projectId: string, sprint: PulseSprint, scope?: PulseSprintScope): void {
    this.sprints.set(sprint.id, { projectId, sprint });
    if (scope !== undefined) this.scopes.set(sprint.id, scope);
  }

  async find(projectId: string, sprintId: string): Promise<PulseSprint | null> {
    const found = this.sprints.get(sprintId);
    return found?.projectId === projectId ? found.sprint : null;
  }

  async scope(sprintId: string): Promise<PulseSprintScope> {
    return this.scopes.get(sprintId) ?? { log: [], committedIssueCount: 0 };
  }
}
