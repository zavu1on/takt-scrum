import { Injectable } from '@nestjs/common';
import { LockProjectUseCase } from '../../projects/application/use-cases/lock-project.use-case.js';
import { ProjectLock } from '../application/ports/project-lock.js';

/** The project lock port on the lock that the projects context owns. */
@Injectable()
export class ProjectsProjectLock extends ProjectLock {
  constructor(private readonly lock: LockProjectUseCase) {
    super();
  }

  holdShared(organizationId: string, projectId: string): Promise<void> {
    return this.lock.execute({ organizationId, projectId });
  }
}
