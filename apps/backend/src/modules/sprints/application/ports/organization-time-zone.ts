/** Reads the time zone of an organization. */
export abstract class OrganizationTimeZone {
  /** @returns the IANA time zone name of the organization */
  abstract of(organizationId: string, membershipId: string): Promise<string>;
}
