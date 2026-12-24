import { type CheckInActor, CheckInProjects } from '../application/ports/check-in-projects.js';

/** Fake projects. Owner and Admin may check in everywhere, others only where they were added. */
export class InMemoryCheckInProjects extends CheckInProjects {
  private readonly projects: { id: string; key: string }[] = [];
  private readonly members = new Set<string>();

  add(id: string, key: string): void {
    this.projects.push({ id, key });
  }

  addMember(membershipId: string, projectKey: string): void {
    this.members.add(`${membershipId}:${projectKey}`);
  }

  async listVisible(): Promise<{ id: string; key: string }[]> {
    return this.projects;
  }

  async canCheckIn(actor: CheckInActor, projectKey: string): Promise<boolean> {
    return (
      actor.organizationRole !== 'member' || this.members.has(`${actor.membershipId}:${projectKey}`)
    );
  }
}
