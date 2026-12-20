import { Injectable } from '@nestjs/common';
import { GetOrganizationUseCase } from '../../organizations/application/use-cases/get-organization.use-case.js';
import { ProjectCreationSettings } from '../application/ports/project-creation-settings.js';

/** Reads the project settings of an organization through the organizations context. */
@Injectable()
export class OrganizationsProjectCreationSettings extends ProjectCreationSettings {
  constructor(private readonly getOrganization: GetOrganizationUseCase) {
    super();
  }

  async membersCanCreateProjects(organizationId: string, membershipId: string): Promise<boolean> {
    const { organization } = await this.getOrganization.execute({ organizationId, membershipId });
    return organization.settings.membersCanCreateProjects;
  }
}
