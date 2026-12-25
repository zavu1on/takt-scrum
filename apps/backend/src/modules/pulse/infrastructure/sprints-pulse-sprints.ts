import { Injectable } from '@nestjs/common';
import { GetSprintScopeUseCase } from '../../sprints/application/use-cases/get-sprint-scope.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import { SprintScopeChangeKinds } from '../../sprints/domain/sprint-scope-change.js';
import { SprintStatuses } from '../../sprints/domain/sprint-statuses.js';
import {
  type PulseSprint,
  type PulseSprintScope,
  PulseSprints,
} from '../application/ports/pulse-sprints.js';
import { ScopeLogKinds } from '../domain/scope-log.js';

const LOG_KINDS: Record<SprintScopeChangeKinds, ScopeLogKinds> = {
  [SprintScopeChangeKinds.Added]: ScopeLogKinds.Added,
  [SprintScopeChangeKinds.Removed]: ScopeLogKinds.Removed,
  [SprintScopeChangeKinds.EstimateChanged]: ScopeLogKinds.EstimateChanged,
};

/** Reads a sprint and its scope log through the sprints context. */
@Injectable()
export class SprintsPulseSprints extends PulseSprints {
  constructor(
    private readonly getSprint: GetSprintUseCase,
    private readonly getScope: GetSprintScopeUseCase,
  ) {
    super();
  }

  async find(projectId: string, sprintId: string): Promise<PulseSprint | null> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    if (sprint === null) return null;
    return {
      id: sprint.id,
      isActive: sprint.status === SprintStatuses.Active,
      period: sprint.period,
      committedPoints: sprint.committedPoints ?? 0,
    };
  }

  async scope(sprintId: string): Promise<PulseSprintScope> {
    const { changes, committedIssueCount } = await this.getScope.execute({ sprintId });
    return {
      committedIssueCount,
      log: changes.map(({ issueId, kind, pointsBefore, pointsAfter }) => ({
        issueId,
        kind: LOG_KINDS[kind],
        pointsBefore,
        pointsAfter,
      })),
    };
  }
}
