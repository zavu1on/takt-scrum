import {
  type MyOrganizationsResponse,
  type OrganizationResponse,
  myOrganizationsResponseSchema,
  organizationResponseSchema,
} from '@takt/contracts';
import type { MyOrganization } from '../application/use-cases/list-my-organizations.use-case.js';
import type { Membership } from '../domain/membership.js';
import type { Organization } from '../domain/organization.js';

/** @returns the address of the logo of the organization, or `null` */
export const logoUrl = (organization: Organization) =>
  organization.logoId === null ? null : `/api/organization-logos/${organization.logoId}`;

/** Builds the organization body for the member whose membership is given. */
export function toOrganizationResponse(
  organization: Organization,
  membership: Membership,
): OrganizationResponse {
  return organizationResponseSchema.parse({
    id: organization.id,
    name: organization.name.value,
    slug: organization.slug.value,
    logoUrl: logoUrl(organization),
    timezone: organization.settings.timezone,
    workingDays: [...organization.settings.workingDays.days],
    membersCanCreateProjects: organization.settings.membersCanCreateProjects,
    role: membership.role,
  });
}

export function toMyOrganizationsResponse(items: MyOrganization[]): MyOrganizationsResponse {
  return myOrganizationsResponseSchema.parse(
    items.map(({ organization, membership }) => ({
      id: organization.id,
      name: organization.name.value,
      slug: organization.slug.value,
      logoUrl: logoUrl(organization),
      role: membership.role,
    })),
  );
}
