import { Injectable } from '@nestjs/common';
import { CheckProjectAssigneeUseCase } from '../../projects/application/use-cases/check-project-assignee.use-case.js';
import { AssigneePolicy } from '../application/ports/assignee-policy.js';

/** The assignee policy port on the check that the projects context owns. */
@Injectable()
export class ProjectsAssigneePolicy extends AssigneePolicy {
  constructor(private readonly check: CheckProjectAssigneeUseCase) {
    super();
  }

  isEligible(organizationId: string, projectId: string, userId: string): Promise<boolean> {
    return this.check.execute({ organizationId, projectId, userId });
  }
}
