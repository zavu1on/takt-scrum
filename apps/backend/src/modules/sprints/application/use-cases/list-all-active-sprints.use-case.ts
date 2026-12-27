import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

/**
 * Lists the active sprints of all organizations for background work. It does not check any
 * permission, so no route may call it.
 */
@Injectable()
export class ListAllActiveSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(): Promise<Sprint[]> {
    return this.sprints.listAllActive();
  }
}
