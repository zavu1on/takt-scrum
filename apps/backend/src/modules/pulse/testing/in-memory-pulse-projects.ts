import { PulseProjects } from '../application/ports/pulse-projects.js';

/** Projects that are not archived. */
export class InMemoryPulseProjects extends PulseProjects {
  private readonly projects = new Map<string, string>();

  add(projectId: string, key: string): void {
    this.projects.set(projectId, key);
  }

  async keys(projectIds: readonly string[]): Promise<Map<string, string>> {
    return new Map([...this.projects].filter(([projectId]) => projectIds.includes(projectId)));
  }
}
