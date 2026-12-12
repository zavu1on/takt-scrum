import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type OrganizationAsMember, asMember } from './organization-as-member.js';

export interface UpdateOrganizationSettingsCommand {
  organizationId: string;
  membershipId: string;
  name?: string;
  slug?: string;
  timezone?: string;
  workingDays?: readonly number[];
  membersCanCreateProjects?: boolean;
}

/** Changes the name, slug and settings of an organization. Only an Owner or an Admin may do it. */
@Injectable()
export class UpdateOrganizationSettingsUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * All changes are saved together or not at all.
   * @throws OrganizationNotFoundError
   * @throws ForbiddenRoleError when the actor is a Member
   * @throws InvalidOrganizationNameError
   * @throws InvalidSlugError
   * @throws InvalidWorkingDaysError
   * @throws SlugTakenError when another organization has the slug
   */
  execute(command: UpdateOrganizationSettingsCommand): Promise<OrganizationAsMember> {
    return this.unitOfWork.run(async () => {
      const found = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const { organization, membership } = found;
      if (command.name !== undefined) organization.rename(membership, command.name);
      if (command.slug !== undefined) organization.changeSlug(membership, command.slug);
      organization.changeSettings(membership, {
        timezone: command.timezone,
        workingDays: command.workingDays,
        membersCanCreateProjects: command.membersCanCreateProjects,
      });
      await this.organizations.save(organization);
      return found;
    });
  }
}
