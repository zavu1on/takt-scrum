import { Injectable, Logger } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import { deleteLogoFile } from '../organization-logo-object-key.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type OrganizationAsMember, asMember } from './organization-as-member.js';

export interface RemoveOrganizationLogoCommand {
  organizationId: string;
  membershipId: string;
}

/** Removes the logo of an organization. */
@Injectable()
export class RemoveOrganizationLogoUseCase {
  private readonly logger = new Logger(RemoveOrganizationLogoUseCase.name);

  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly storage: ObjectStorage,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws ForbiddenRoleError when the actor is a Member
   */
  async execute(command: RemoveOrganizationLogoCommand): Promise<OrganizationAsMember> {
    const { previous, found } = await this.unitOfWork.run(async () => {
      const loaded = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const removed = loaded.organization.removeLogo(loaded.membership);
      await this.organizations.save(loaded.organization);
      return { previous: removed, found: loaded };
    });
    await deleteLogoFile(this.storage, this.logger, previous);
    return found;
  }
}
