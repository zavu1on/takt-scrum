import { Injectable } from '@nestjs/common';
import type { OrganizationSettings } from '../../domain/organization-settings.js';
import { OrganizationRepository } from '../ports/organization.repository.js';

export interface ListOrganizationSettingsCommand {
  organizationIds: readonly string[];
}

export interface OrganizationSettingsEntry {
  organizationId: string;
  settings: OrganizationSettings;
}

/**
 * Reads the settings of several organizations for background work. It does not check any
 * membership, so no route may call it.
 */
@Injectable()
export class ListOrganizationSettingsUseCase {
  constructor(private readonly organizations: OrganizationRepository) {}

  /** @returns the settings of those listed organizations that are not deleted */
  async execute(command: ListOrganizationSettingsCommand): Promise<OrganizationSettingsEntry[]> {
    const organizations = await this.organizations.findNotDeleted(command.organizationIds);
    return organizations.map(({ id, settings }) => ({ organizationId: id, settings }));
  }
}
