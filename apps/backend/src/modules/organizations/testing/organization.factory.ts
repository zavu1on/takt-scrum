import { Membership } from '../domain/membership.js';
import { OrganizationName } from '../domain/organization-name.js';
import { MembershipStatuses, OrganizationRoles } from '../domain/organization-roles.js';
import { OrganizationSettings } from '../domain/organization-settings.js';
import { Organization } from '../domain/organization.js';
import { Slug } from '../domain/slug.js';

const DEFAULT_TIME = new Date('2026-12-01T09:00:00Z');

export interface AnOrganizationOptions {
  id?: string;
  name?: string;
  slug?: string;
  timezone?: string;
  logoId?: string | null;
  deletedAt?: Date | null;
  /** User of the default Owner membership. */
  ownerId?: string;
  /** Replaces the default Owner membership. */
  memberships?: Membership[];
  /** Added after the default Owner membership. */
  extraMemberships?: Membership[];
}

/** Builds a stored organization with one active Owner. Only the fields that matter to a test are set. */
export function anOrganization(options: AnOrganizationOptions = {}): Organization {
  const id = options.id ?? 'org-1';
  const owner = Membership.restore({
    id: `${id}-owner`,
    userId: options.ownerId ?? 'user-1',
    role: OrganizationRoles.Owner,
    status: MembershipStatuses.Active,
    joinedAt: DEFAULT_TIME,
    removedAt: null,
    lastVisitedAt: null,
  });
  return Organization.restore({
    id,
    name: OrganizationName.restore(options.name ?? 'Acme'),
    slug: Slug.restore(options.slug ?? 'acme'),
    logoId: options.logoId ?? null,
    settings: OrganizationSettings.initial(options.timezone ?? 'Europe/Moscow'),
    deletedAt: options.deletedAt ?? null,
    createdAt: DEFAULT_TIME,
    memberships: options.memberships ?? [owner, ...(options.extraMemberships ?? [])],
  });
}
