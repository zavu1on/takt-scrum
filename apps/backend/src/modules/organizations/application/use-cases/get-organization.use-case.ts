import { Injectable } from '@nestjs/common';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type OrganizationAsMember, asMember } from './organization-as-member.js';

export interface GetOrganizationCommand {
  organizationId: string;
  membershipId: string;
}

/** Reads the settings of an organization for any of its members. */
@Injectable()
export class GetOrganizationUseCase {
  constructor(private readonly organizations: OrganizationRepository) {}

  /** @throws OrganizationNotFoundError */
  async execute(command: GetOrganizationCommand): Promise<OrganizationAsMember> {
    return asMember(
      await this.organizations.findById(command.organizationId),
      command.membershipId,
    );
  }
}
