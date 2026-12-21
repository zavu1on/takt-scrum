import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { IssueEstimateChangedInSprint } from '../../domain/sprint-scope-change.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';

export interface RecordSprintEstimateChangeCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
  issueId: string;
  from: number | null;
  to: number | null;
  actorUserId: string;
  at: Date;
}

/**
 * Logs a change of the estimate of an issue in an active sprint. It opens no transaction: the
 * caller runs it inside its own `unitOfWork.run`, with the same time as its own records.
 */
@Injectable()
export class RecordSprintEstimateChangeUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly scope: SprintScopeRepository,
  ) {}

  /**
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotActiveError when the sprint is not active
   */
  async execute(command: RecordSprintEstimateChangeCommand): Promise<void> {
    const sprint = await this.sprints.findInProject(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new SprintNotFoundError('The project has no such sprint');
    }
    sprint.assertScopeOpen();
    await this.scope.append(
      IssueEstimateChangedInSprint.of(
        {
          id: newId(),
          organizationId: command.organizationId,
          sprintId: command.sprintId,
          issueId: command.issueId,
          actorId: command.actorUserId,
          occurredAt: command.at,
        },
        command.from,
        command.to,
      ),
    );
  }
}
