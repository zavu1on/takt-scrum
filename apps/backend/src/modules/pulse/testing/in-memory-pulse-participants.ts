import { PulseParticipants } from '../application/ports/pulse-participants.js';

export class InMemoryPulseParticipants extends PulseParticipants {
  private readonly members = new Map<string, string[]>();

  put(projectKey: string, userIds: string[]): void {
    this.members.set(projectKey, userIds);
  }

  async list(_organizationId: string, projectKey: string): Promise<string[]> {
    return this.members.get(projectKey) ?? [];
  }
}
