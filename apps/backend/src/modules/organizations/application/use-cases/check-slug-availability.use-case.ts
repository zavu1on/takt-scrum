import { Injectable } from '@nestjs/common';
import { Slug } from '../../domain/slug.js';
import { OrganizationRepository } from '../ports/organization.repository.js';

export interface CheckSlugAvailabilityCommand {
  userId: string;
  slug: string;
  /** The organization being edited. Its own slug counts as free. */
  organizationId?: string;
}

export interface SlugAvailability {
  slug: string;
  available: boolean;
  suggestion: string | null;
}

/** Tells whether a slug is free and suggests another one when it is not. */
@Injectable()
export class CheckSlugAvailabilityUseCase {
  constructor(private readonly organizations: OrganizationRepository) {}

  /** @throws InvalidSlugError when the slug breaks the format */
  async execute(command: CheckSlugAvailabilityCommand): Promise<SlugAvailability> {
    const slug = Slug.create(command.slug);
    const owner = await this.organizations.findBySlug(slug.value);
    // The slug is own only for a member, so a stranger cannot probe an organization by its id.
    const isOwn =
      owner !== null &&
      owner.id === command.organizationId &&
      owner.membershipOf(command.userId) !== undefined;
    if (owner === null || isOwn) {
      return { slug: slug.value, available: true, suggestion: null };
    }

    const taken = await this.organizations.slugsStartingWith(slug.value);
    return { slug: slug.value, available: false, suggestion: slug.suggestNext(taken).value };
  }
}
