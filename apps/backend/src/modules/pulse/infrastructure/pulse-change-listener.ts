import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../prisma/unit-of-work.js';
import type { CheckInSent } from '../../check-ins/application/check-in-sent-handlers.js';
import type { IssueAction } from '../../issues/application/issue-action-handlers.js';
import { RequestPulseRecalculationUseCase } from '../application/use-cases/request-pulse-recalculation.use-case.js';

/**
 * Learns about the actions that change the Pulse. It runs inside their transactions, so it only
 * keeps work for after the commit: no query and no lock is added to the action.
 */
@Injectable()
export class PulseChangeListener {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly requestRecalculation: RequestPulseRecalculationUseCase,
  ) {}

  async onIssueAction(action: IssueAction): Promise<void> {
    for (const sprintId of sprintsOf(action)) {
      const { organizationId, projectId } = action;
      await this.changed({ organizationId, projectId, sprintId });
    }
  }

  onCheckInSent(event: CheckInSent): Promise<void> {
    return this.changed(event);
  }

  private changed({ organizationId, projectId, sprintId }: CheckInSent): Promise<void> {
    return this.unitOfWork.afterCommit(`pulse:${sprintId}`, () =>
      this.requestRecalculation.execute({ organizationId, projectId, sprintId }),
    );
  }
}

/** @returns the sprints whose Pulse the action changes; comments change none */
function sprintsOf(action: IssueAction): string[] {
  switch (action.kind) {
    case 'issueChanged':
    case 'issueBlockChanged':
    case 'issueDeleted':
      return action.sprintId === null ? [] : [action.sprintId];
    case 'issueSprintChanged':
      return [action.fromSprintId, action.toSprintId].filter((sprintId) => sprintId !== null);
    case 'commentAdded':
    case 'mentionsAdded':
    case 'commentDeleted':
      return [];
  }
}
