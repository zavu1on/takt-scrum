import {
  type BlockingOrganization,
  OrganizationMemberships,
} from '../application/ports/organization-memberships.js';

/** Fake of the port for unit tests. It remembers who departed. */
export class InMemoryOrganizationMemberships extends OrganizationMemberships {
  private readonly blocking = new Map<string, BlockingOrganization[]>();
  readonly departed: string[] = [];
  /** Makes `departAll` fail, to see that the deletion is undone as a whole. */
  failDeparture: Error | null = null;

  /** The user is the Owner of the organizations among other members. */
  setBlocking(userId: string, organizations: BlockingOrganization[]): void {
    this.blocking.set(userId, organizations);
  }

  findBlockingOwnerships(userId: string): Promise<BlockingOrganization[]> {
    return Promise.resolve(this.blocking.get(userId) ?? []);
  }

  departAll(userId: string): Promise<void> {
    if (this.failDeparture !== null) return Promise.reject(this.failDeparture);
    this.departed.push(userId);
    return Promise.resolve();
  }
}
