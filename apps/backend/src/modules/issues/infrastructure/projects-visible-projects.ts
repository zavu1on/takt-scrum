import { Injectable } from '@nestjs/common';
import { ListVisibleProjectsUseCase } from '../../projects/application/use-cases/list-visible-projects.use-case.js';
import { type VisibleProject, VisibleProjects } from '../application/ports/visible-projects.js';

/** The visible projects port on the rule that the projects context owns. */
@Injectable()
export class ProjectsVisibleProjects extends VisibleProjects {
  constructor(private readonly list: ListVisibleProjectsUseCase) {
    super();
  }

  listFor(organizationId: string, membershipId: string): Promise<VisibleProject[]> {
    return this.list.execute({ organizationId, membershipId });
  }
}
