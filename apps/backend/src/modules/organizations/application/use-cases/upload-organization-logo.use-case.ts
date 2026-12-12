import { Injectable, Logger } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { ImageProcessor } from '../../../../storage/application/ports/image-processor.js';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import { InvalidImageError } from '../../../../storage/domain/invalid-image.error.js';
import { InvalidLogoImageError } from '../../domain/organizations.errors.js';
import {
  ORG_LOGO_CONTENT_TYPE,
  ORG_LOGO_SIZE_PX,
  deleteLogoFile,
  organizationLogoObjectKey,
} from '../organization-logo-object-key.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type OrganizationAsMember, asMember } from './organization-as-member.js';

export interface UploadOrganizationLogoCommand {
  organizationId: string;
  membershipId: string;
  file: Buffer;
}

/** Replaces the logo of an organization with an uploaded image. */
@Injectable()
export class UploadOrganizationLogoUseCase {
  private readonly logger = new Logger(UploadOrganizationLogoUseCase.name);

  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly storage: ObjectStorage,
    private readonly images: ImageProcessor,
  ) {}

  /**
   * Order: normalize, put the new object, save the organization, delete the previous object.
   * A failure before the save leaves the old logo in place and removes the new file.
   * @throws OrganizationNotFoundError
   * @throws ForbiddenRoleError when the actor is a Member
   * @throws InvalidLogoImageError
   */
  async execute(command: UploadOrganizationLogoCommand): Promise<OrganizationAsMember> {
    const image = await this.images
      .normalizeSquareImage(command.file, ORG_LOGO_SIZE_PX)
      .catch((error: unknown) => {
        if (error instanceof InvalidImageError) {
          throw new InvalidLogoImageError('Logo must be a JPEG, PNG or WebP image');
        }
        throw error;
      });
    const logoId = newId();
    await this.storage.put(organizationLogoObjectKey(logoId), image, ORG_LOGO_CONTENT_TYPE);

    let previous: string | null;
    let found: OrganizationAsMember;
    try {
      ({ previous, found } = await this.unitOfWork.run(async () => {
        const loaded = asMember(
          await this.organizations.findByIdForUpdate(command.organizationId),
          command.membershipId,
        );
        const replaced = loaded.organization.replaceLogo(loaded.membership, logoId);
        await this.organizations.save(loaded.organization);
        return { previous: replaced, found: loaded };
      }));
    } catch (error) {
      await deleteLogoFile(this.storage, this.logger, logoId);
      throw error;
    }
    await deleteLogoFile(this.storage, this.logger, previous);
    return found;
  }
}
