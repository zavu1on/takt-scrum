import { Injectable } from '@nestjs/common';
import { type SprintStay, SprintStays } from '../../domain/sprint-stays.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';

export interface ListSprintStaysCommand {
  sprintId: string;
  startedAt: Date;
  completedAt: Date;
}

/**
 * Says when the issues of a completed sprint were in it. It checks neither the sprint nor the
 * rights, so the caller does that.
 */
@Injectable()
export class ListSprintStaysUseCase {
  constructor(private readonly scope: SprintScopeRepository) {}

  async execute({ sprintId, ...period }: ListSprintStaysCommand): Promise<SprintStay[]> {
    const [items, changes] = await Promise.all([
      this.scope.listItems(sprintId),
      this.scope.listChanges(sprintId),
    ]);
    return SprintStays.of({ items, changes, ...period });
  }
}
