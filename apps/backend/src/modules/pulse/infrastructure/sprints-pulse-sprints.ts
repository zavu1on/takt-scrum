import { Injectable } from '@nestjs/common';
import { GetSprintScopeUseCase } from '../../sprints/application/use-cases/get-sprint-scope.use-case.js';
import { ListAllActiveSprintsUseCase } from '../../sprints/application/use-cases/list-all-active-sprints.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import { SprintScopeChangeKinds } from '../../sprints/domain/sprint-scope-change.js';
import type { Sprint } from '../../sprints/domain/sprint.js';
import { SprintStatuses } from '../../sprints/domain/sprint-statuses.js';
import {
  type ActivePulseSprint,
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

function toPulseSprint(sprint: Sprint): PulseSprint {
  return {
    id: sprint.id,
    isActive: sprint.status === SprintStatuses.Active,
    period: sprint.period,
    committedPoints: sprint.committedPoints ?? 0,
    startedAt: sprint.startedAt,
  };
}

/** Reads a sprint and its scope log through the sprints context. */
@Injectable()
export class SprintsPulseSprints extends PulseSprints {
  constructor(
    private readonly getSprint: GetSprintUseCase,
    private readonly getScope: GetSprintScopeUseCase,
    private readonly listAllActive: ListAllActiveSprintsUseCase,
  ) {
    super();
  }

  async find(projectId: string, sprintId: string): Promise<PulseSprint | null> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    return sprint === null ? null : toPulseSprint(sprint);
  }

  async listActive(): Promise<ActivePulseSprint[]> {
    const sprints = await this.listAllActive.execute();
    return sprints.map((sprint) => ({
      ...toPulseSprint(sprint),
      organizationId: sprint.organizationId,
      projectId: sprint.projectId,
    }));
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
