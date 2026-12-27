import { Injectable } from '@nestjs/common';
import type { SprintScopeChange } from '../../domain/sprint-scope-change.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';

export interface GetSprintScopeCommand {
  sprintId: string;
}

export interface SprintScopeLog {
  /** From the newest entry to the oldest. */
  changes: SprintScopeChange[];
  committedIssueCount: number;
}

/**
 * Reads the commitment size and the scope log of a sprint. It checks neither the sprint nor the
 * rights, so the caller does that.
 */
@Injectable()
export class GetSprintScopeUseCase {
  constructor(private readonly scope: SprintScopeRepository) {}

  async execute(command: GetSprintScopeCommand): Promise<SprintScopeLog> {
    return {
      changes: await this.scope.listChanges(command.sprintId),
      committedIssueCount: await this.scope.countCommitted(command.sprintId),
    };
  }
}
