import { Injectable } from '@nestjs/common';
import { OrganizationNotFoundError } from '../../domain/organizations.errors.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { activeMemberViews, type MemberView } from './member-view.js';

export interface ListActiveMembersCommand {
  organizationId: string;
}

/**
 * Lists the active members of an organization for other contexts. It does not check who asks, so
 * the caller has checked the access, or it is the system itself.
 */
@Injectable()
export class ListActiveMembersUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly users: UserDirectory,
  ) {}

  /** @throws OrganizationNotFoundError when the organization is missing or deleted */
  async execute(command: ListActiveMembersCommand): Promise<MemberView[]> {
    const organization = await this.organizations.findById(command.organizationId);
    if (organization === null || organization.deletedAt !== null) {
      throw new OrganizationNotFoundError('Organization not found');
    }
    return activeMemberViews(organization, this.users);
  }
}
