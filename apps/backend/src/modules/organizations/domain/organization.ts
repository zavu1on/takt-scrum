import { Membership } from './membership.js';
import { OrganizationRoles } from './organization-roles.js';
import { OrganizationName } from './organization-name.js';
import { OrganizationSettings } from './organization-settings.js';
import {
  CannotRemoveSelfError,
  ForbiddenRoleError,
  InvalidTransferTargetError,
  OwnerCannotLeaveError,
  OwnerHasMembersError,
  OwnerRoleLockedError,
  RoleNotAssignableError,
  SingleOwnerViolationError,
} from './organizations.errors.js';
import { Slug } from './slug.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';

export interface OrganizationState {
  id: string;
  name: OrganizationName;
  slug: Slug;
  logoId: string | null;
  settings: OrganizationSettings;
  deletedAt: Date | null;
  createdAt: Date;
  memberships: Membership[];
}

export interface FoundOrganizationInput {
  id: string;
  name: string;
  slug: string;
  /** Time zone of the founder. */
  timezone: string;
  ownerId: string;
  ownerMembershipId: string;
}

/** A team workspace. It owns its memberships, including removed ones. */
export class Organization {
  private constructor(private readonly state: OrganizationState) {}

  /**
   * Creates an organization whose founder is its only member and Owner.
   * @throws InvalidOrganizationNameError when the name has a wrong length
   * @throws InvalidSlugError when the slug breaks the format
   */
  static found(input: FoundOrganizationInput, now: Date): Organization {
    const organization = new Organization({
      id: input.id,
      name: OrganizationName.create(input.name),
      slug: Slug.create(input.slug),
      logoId: null,
      settings: OrganizationSettings.initial(input.timezone),
      deletedAt: null,
      createdAt: now,
      memberships: [
        Membership.join(
          { id: input.ownerMembershipId, userId: input.ownerId, role: OrganizationRoles.Owner },
          now,
        ),
      ],
    });
    organization.assertSingleOwner();
    return organization;
  }

  /** Restores a stored organization. The creation rules are not checked. */
  static restore(state: OrganizationState): Organization {
    return new Organization({ ...state, memberships: [...state.memberships] });
  }

  get id() {
    return this.state.id;
  }
  get name() {
    return this.state.name;
  }
  get slug() {
    return this.state.slug;
  }
  get logoId() {
    return this.state.logoId;
  }
  get settings() {
    return this.state.settings;
  }
  get deletedAt() {
    return this.state.deletedAt;
  }
  get createdAt() {
    return this.state.createdAt;
  }
  get memberships(): readonly Membership[] {
    return this.state.memberships;
  }

  /** @returns the active membership of the user, or `undefined` */
  membershipOf(userId: string): Membership | undefined {
    return this.state.memberships.find((member) => member.userId === userId && member.isActive);
  }

  /** @returns the active membership with the id, or `undefined` */
  membershipById(membershipId: string): Membership | undefined {
    return this.state.memberships.find((member) => member.id === membershipId && member.isActive);
  }

  /**
   * @throws ForbiddenRoleError when the actor is not an Owner or an Admin
   * @throws InvalidOrganizationNameError when the name has a wrong length
   */
  rename(actor: Membership, name: string): void {
    this.assertCanManage(actor);
    this.state.name = OrganizationName.create(name);
  }

  /**
   * @throws ForbiddenRoleError when the actor is not an Owner or an Admin
   * @throws InvalidSlugError when the slug breaks the format
   */
  changeSlug(actor: Membership, slug: string): void {
    this.assertCanManage(actor);
    this.state.slug = Slug.create(slug);
  }

  /**
   * Changes the given settings and keeps the others. Nothing changes when a value is wrong.
   * @throws ForbiddenRoleError when the actor is not an Owner or an Admin
   * @throws InvalidWorkingDaysError when the working days are empty, repeated or not weekdays
   */
  changeSettings(
    actor: Membership,
    change: {
      timezone?: string;
      workingDays?: readonly number[];
      membersCanCreateProjects?: boolean;
    },
  ): void {
    this.assertCanManage(actor);
    const current = this.state.settings;
    this.state.settings = new OrganizationSettings(
      change.timezone ?? current.timezone,
      change.workingDays === undefined
        ? current.workingDays
        : WorkingDays.fromDays(change.workingDays),
      change.membersCanCreateProjects ?? current.membersCanCreateProjects,
    );
  }

  /** Remembers that the member opened the organization. Every member may do it. */
  recordVisit(actor: Membership, now: Date): void {
    this.replaceMembership(actor, actor.visit(now));
  }

  /**
   * @returns the id of the previous logo, or `null` when there was none
   * @throws ForbiddenRoleError when the actor is not an Owner or an Admin
   */
  replaceLogo(actor: Membership, logoId: string): string | null {
    this.assertCanManage(actor);
    const previous = this.state.logoId;
    this.state.logoId = logoId;
    return previous;
  }

  /**
   * @returns the id of the removed logo, or `null` when there was none
   * @throws ForbiddenRoleError when the actor is not an Owner or an Admin
   */
  removeLogo(actor: Membership): string | null {
    this.assertCanManage(actor);
    const previous = this.state.logoId;
    this.state.logoId = null;
    return previous;
  }

  /**
   * The member leaves the organization and loses access at once.
   * @throws OwnerCannotLeaveError when the member is the Owner
   */
  leave(member: Membership, now: Date): void {
    if (member.role === OrganizationRoles.Owner) {
      throw new OwnerCannotLeaveError('The Owner must transfer the ownership before leaving');
    }
    this.replaceMembership(member, member.remove(now));
    this.assertSingleOwner();
  }

  /**
   * The target becomes the Owner and the actor becomes an Admin.
   * @throws ForbiddenRoleError when the actor is not the Owner
   * @throws InvalidTransferTargetError when the target is the actor, removed or from another organization
   */
  transferOwnership(actor: Membership, target: Membership): void {
    if (actor.role !== OrganizationRoles.Owner || !actor.isActive) {
      throw new ForbiddenRoleError('Only the Owner can transfer the ownership');
    }
    if (target.id === actor.id || this.membershipById(target.id) === undefined) {
      throw new InvalidTransferTargetError(
        'The new Owner must be another active member of the organization',
      );
    }
    this.replaceMembership(actor, actor.withRole(OrganizationRoles.Admin));
    this.replaceMembership(target, target.withRole(OrganizationRoles.Owner));
    this.assertSingleOwner();
  }

  /**
   * @throws ForbiddenRoleError when the actor is a Member, or an Admin changes the Owner
   * @throws RoleNotAssignableError when the role is `owner`
   * @throws OwnerRoleLockedError when the Owner changes their own role
   */
  changeRole(actor: Membership, target: Membership, role: OrganizationRoles): void {
    this.assertCanManage(actor);
    if (role === OrganizationRoles.Owner) {
      throw new RoleNotAssignableError('The role owner is given by an ownership transfer');
    }
    if (target.role === OrganizationRoles.Owner) {
      if (target.id === actor.id) {
        throw new OwnerRoleLockedError('The Owner cannot change their own role');
      }
      throw new ForbiddenRoleError('Only the Owner can change the role of the Owner');
    }
    this.replaceMembership(target, target.withRole(role));
    this.assertSingleOwner();
  }

  /**
   * The target loses access at once.
   * @throws ForbiddenRoleError when the actor is a Member, or an Admin removes the Owner
   * @throws CannotRemoveSelfError when the actor removes their own membership
   */
  removeMember(actor: Membership, target: Membership, now: Date): void {
    this.assertCanManage(actor);
    if (target.id === actor.id) {
      throw new CannotRemoveSelfError('Use leaving to remove your own membership');
    }
    if (target.role === OrganizationRoles.Owner) {
      throw new ForbiddenRoleError('The Owner cannot be removed');
    }
    this.replaceMembership(target, target.remove(now));
    this.assertSingleOwner();
  }

  /**
   * Gives the user an active membership. A removed membership of the user is restored with the
   * new role, so the user never has two memberships. An active membership stays as it is.
   * @param membershipId id of the new membership, used only when the user has none
   * @returns the active membership of the user
   */
  admit(userId: string, membershipId: string, role: OrganizationRoles, now: Date): Membership {
    const existing = this.state.memberships.find((member) => member.userId === userId);
    if (existing === undefined) {
      const created = Membership.join({ id: membershipId, userId, role }, now);
      this.state.memberships.push(created);
      return created;
    }
    if (existing.isActive) return existing;
    const restored = existing.rejoin(role);
    this.replaceMembership(existing, restored);
    return restored;
  }

  /**
   * @returns whether the user is the Owner of this organization while other members are active,
   * so the account of the user cannot be deleted before the ownership is transferred
   */
  hasBlockingOwner(userId: string): boolean {
    if (this.state.deletedAt !== null) return false;
    const member = this.membershipOf(userId);
    return member?.role === OrganizationRoles.Owner && this.activeMemberCount() > 1;
  }

  /**
   * The account of the user is deleted. The organization is marked deleted when the user is its
   * only active member, otherwise the membership of the user is removed. The slug stays taken.
   * Nothing happens when the user has no active membership.
   * @throws OwnerHasMembersError when the user is the Owner and other members are active
   */
  departAccount(userId: string, now: Date): void {
    const member = this.membershipOf(userId);
    if (member === undefined || this.state.deletedAt !== null) return;
    if (this.activeMemberCount() === 1) {
      this.state.deletedAt = now;
      return;
    }
    if (member.role === OrganizationRoles.Owner) {
      throw new OwnerHasMembersError('The Owner must transfer the ownership before departing');
    }
    this.replaceMembership(member, member.remove(now));
    this.assertSingleOwner();
  }

  /** @throws SingleOwnerViolationError unless exactly one active member is an Owner */
  assertSingleOwner(): void {
    const owners = this.state.memberships.filter(
      (member) => member.isActive && member.role === OrganizationRoles.Owner,
    );
    if (owners.length !== 1) {
      throw new SingleOwnerViolationError(
        `An organization needs exactly one active Owner, found ${owners.length}`,
      );
    }
  }

  private activeMemberCount(): number {
    return this.state.memberships.filter((member) => member.isActive).length;
  }

  private assertCanManage(actor: Membership): void {
    const allowed =
      actor.role === OrganizationRoles.Owner || actor.role === OrganizationRoles.Admin;
    if (!allowed || !actor.isActive) {
      throw new ForbiddenRoleError('Only an Owner or an Admin can change the organization');
    }
  }

  private replaceMembership(current: Membership, next: Membership): void {
    const index = this.state.memberships.findIndex((member) => member.id === current.id);
    if (index === -1) throw new Error(`Membership ${current.id} is not in organization ${this.id}`);
    this.state.memberships[index] = next;
  }
}
