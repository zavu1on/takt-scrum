import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { Organization } from '../../domain/organization.js';
import { Clock } from '../ports/clock.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';

export interface CreateOrganizationCommand {
  userId: string;
  name: string;
  slug: string;
}

/** Creates an organization and makes the creator its Owner. */
@Injectable()
export class CreateOrganizationUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly users: UserDirectory,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws InvalidOrganizationNameError when the name has a wrong length
   * @throws InvalidSlugError when the slug breaks the format
   * @throws SlugTakenError when another organization has the slug
   */
  async execute(command: CreateOrganizationCommand): Promise<Organization> {
    const [creator] = await this.users.findByIds([command.userId]);
    if (creator === undefined) throw new Error(`User not found: ${command.userId}`);

    const organization = Organization.found(
      {
        id: newId(),
        name: command.name,
        slug: command.slug,
        timezone: creator.timezone,
        ownerId: creator.id,
        ownerMembershipId: newId(),
      },
      this.clock.now(),
    );
    await this.unitOfWork.run(() => this.organizations.save(organization));
    return organization;
  }
}
