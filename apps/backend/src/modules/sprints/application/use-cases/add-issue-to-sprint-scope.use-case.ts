import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { IssueAddedToSprint } from '../../domain/sprint-scope-change.js';
import { SprintScopeItem } from '../../domain/sprint-scope-item.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';

export interface AddIssueToSprintScopeCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
  issueId: string;
  /** The estimate of the issue now. */
  points: number | null;
  actorUserId: string;
  at: Date;
}

/**
 * Records that an issue joined an active sprint. It opens no transaction: the caller runs it
 * inside its own `unitOfWork.run`, with the same time as its own records.
 */
@Injectable()
export class AddIssueToSprintScopeUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly scope: SprintScopeRepository,
  ) {}

  /**
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotActiveError when the sprint is not active
   */
  async execute(command: AddIssueToSprintScopeCommand): Promise<void> {
    const sprint = await this.sprints.findInProject(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new SprintNotFoundError('The project has no such sprint');
    }
    sprint.assertScopeOpen();
    const existing = await this.scope.find(command.sprintId, command.issueId);
    let item: SprintScopeItem;
    if (existing === null) {
      item = SprintScopeItem.addAfterStart({
        sprintId: command.sprintId,
        issueId: command.issueId,
        organizationId: command.organizationId,
        points: command.points,
        at: command.at,
      });
    } else {
      existing.readd();
      item = existing;
    }
    await this.scope.save(item);
    await this.scope.append(
      IssueAddedToSprint.of(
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
