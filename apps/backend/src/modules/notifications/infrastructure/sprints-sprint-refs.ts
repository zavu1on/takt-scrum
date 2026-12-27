import { Injectable } from '@nestjs/common';
import { FindSprintRefsUseCase } from '../../sprints/application/use-cases/find-sprint-refs.use-case.js';
import { type SprintRef, SprintRefs } from '../application/ports/sprint-refs.js';

/** The sprint references port on the use case of the sprints context. */
@Injectable()
export class SprintsSprintRefs extends SprintRefs {
  constructor(private readonly find: FindSprintRefsUseCase) {
    super();
  }

  findByIds(organizationId: string, ids: readonly string[]): Promise<SprintRef[]> {
    return this.find.execute({ organizationId, sprintIds: ids });
  }
}
