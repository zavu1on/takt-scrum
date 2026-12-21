import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { IssueRemovedFromSprint } from '../../domain/sprint-scope-change.js';
import { IssueNotInSprintScopeError, SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';

export interface RemoveIssueFromSprintScopeCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
  issueId: string;
  /** The estimate of the issue now, not the one it had when it joined. */
  points: number | null;
  actorUserId: string;
  at: Date;
}

/**
 * Records that an issue left an active sprint. It opens no transaction: the caller runs it
 * inside its own `unitOfWork.run`, with the same time as its own records.
 */
@Injectable()
export class RemoveIssueFromSprintScopeUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly scope: SprintScopeRepository,
  ) {}

  /**
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotActiveError when the sprint is not active
   * @throws IssueNotInSprintScopeError when the issue has no record in the sprint or is removed
   */
  async execute(command: RemoveIssueFromSprintScopeCommand): Promise<void> {
    const sprint = await this.sprints.findInProject(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new SprintNotFoundError('The project has no such sprint');
    }
    sprint.assertScopeOpen();
    const item = await this.scope.find(command.sprintId, command.issueId);
    if (item === null) {
      throw new IssueNotInSprintScopeError('The issue is not in the sprint scope');
    }
    item.remove(command.at);
    await this.scope.save(item);
    await this.scope.append(
      IssueRemovedFromSprint.of(
        {
          id: newId(),
          organizationId: command.organizationId,
          sprintId: command.sprintId,
          issueId: command.issueId,
          actorId: command.actorUserId,
          occurredAt: command.at,
        },
        command.points,
      ),
    );
  }
}
