import { MembershipStatuses, OrganizationRoles } from './organization-roles.js';

export interface MembershipState {
  id: string;
  userId: string;
  role: OrganizationRoles;
  status: MembershipStatuses;
  joinedAt: Date;
  removedAt: Date | null;
  lastVisitedAt: Date | null;
}

/** The place of a user in an organization. It belongs to the `Organization` aggregate. */
export class Membership {
  private constructor(private readonly state: MembershipState) {}

  /** A new active membership. */
  static join(
    input: { id: string; userId: string; role: OrganizationRoles },
    now: Date,
  ): Membership {
    return new Membership({
      ...input,
      status: MembershipStatuses.Active,
      joinedAt: now,
      removedAt: null,
      lastVisitedAt: null,
    });
  }

  /** Restores a stored membership without checks. */
  static restore(state: MembershipState): Membership {
    return new Membership({ ...state });
  }

  get id() {
    return this.state.id;
  }
  get userId() {
    return this.state.userId;
  }
  get role() {
    return this.state.role;
  }
  get status() {
    return this.state.status;
  }
  get joinedAt() {
    return this.state.joinedAt;
  }
  get removedAt() {
    return this.state.removedAt;
  }
  get lastVisitedAt() {
    return this.state.lastVisitedAt;
  }

  /** @returns a copy of the membership that remembers the visit */
  visit(now: Date): Membership {
    return new Membership({ ...this.state, lastVisitedAt: now });
  }

  /** @returns a copy of the membership with another role */
  withRole(role: OrganizationRoles): Membership {
    return new Membership({ ...this.state, role });
  }

  /** @returns a copy of a removed membership that is active again with the given role */
  rejoin(role: OrganizationRoles): Membership {
    return new Membership({
      ...this.state,
      role,
      status: MembershipStatuses.Active,
      removedAt: null,
    });
  }

  /** @returns a copy of the membership that is removed at the given time */
  remove(now: Date): Membership {
    return new Membership({ ...this.state, status: MembershipStatuses.Removed, removedAt: now });
  }

  get isActive(): boolean {
    return this.state.status === MembershipStatuses.Active;
  }
}
