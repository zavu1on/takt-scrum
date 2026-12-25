import { type CheckInActor, CheckInProjects } from '../application/ports/check-in-projects.js';
import type { CheckInUser } from '../application/ports/check-in-users.js';

/** Fake projects. Owner and Admin may check in everywhere, others only where they were added. */
export class InMemoryCheckInProjects extends CheckInProjects {
  private readonly projects: { id: string; key: string }[] = [];
  private readonly members = new Set<string>();
  private readonly expected = new Map<string, CheckInUser[]>();

  add(id: string, key: string): void {
    this.projects.push({ id, key });
  }

  addMember(membershipId: string, projectKey: string): void {
    this.members.add(`${membershipId}:${projectKey}`);
  }

  /** Sets who is expected to check in to the project, in the order of the list. */
  setExpected(projectKey: string, users: CheckInUser[]): void {
    this.expected.set(projectKey, users);
  }

  async listExpected(_actor: unknown, projectKey: string): Promise<CheckInUser[]> {
    return this.expected.get(projectKey) ?? [];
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
