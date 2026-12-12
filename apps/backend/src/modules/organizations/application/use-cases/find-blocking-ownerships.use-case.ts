import { Injectable } from '@nestjs/common';
import { OrganizationRepository } from '../ports/organization.repository.js';

/** An organization whose Owner cannot delete their account yet. */
export interface BlockingOwnership {
  name: string;
  slug: string;
}

/** Finds the organizations where a user is the Owner among other active members. */
@Injectable()
export class FindBlockingOwnershipsUseCase {
  constructor(private readonly organizations: OrganizationRepository) {}

  async execute(command: { userId: string }): Promise<BlockingOwnership[]> {
    const found = await this.organizations.findActiveByMember(command.userId);
    return found
      .filter((organization) => organization.hasBlockingOwner(command.userId))
      .map((organization) => ({ name: organization.name.value, slug: organization.slug.value }));
  }
}
