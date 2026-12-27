import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import type { IssueTypes } from '../../domain/issue-enums.js';
import { IssueCreatedEvent } from '../../domain/issue-event.js';
import { IssueTitle } from '../../domain/issue-title.js';
import { Issue } from '../../domain/issue.js';
import { StoryPoints } from '../../domain/story-points.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueNumberSequence } from '../ports/issue-number-sequence.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface CreateIssueCommand {
  organizationId: string;
  projectId: string;
  type: IssueTypes;
  title: string;
  storyPoints: number | null;
  /** The current user. */
  reporterId: string;
}

/** Creates an issue at the end of the backlog of a project. */
@Injectable()
export class CreateIssueUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly sequence: IssueNumberSequence,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
  ) {}

  /**
   * The number is taken first: its row lock serializes creations in the project until the commit,
   * so the last rank read afterwards includes the previous creation.
   * @throws InvalidIssueTitleError, InvalidStoryPointsError when a field is invalid
   * @throws EpicCannotBeEstimatedError when an epic has an estimate
   */
  execute(command: CreateIssueCommand): Promise<Issue> {
    const title = IssueTitle.of(command.title);
    const storyPoints = command.storyPoints === null ? null : StoryPoints.of(command.storyPoints);
    return this.unitOfWork.run(async () => {
      const number = await this.sequence.next(command.organizationId, command.projectId);
      const last = await this.issues.lastBacklogRank(command.projectId);
      const createdAt = this.clock.now();
      const issue = Issue.create({
        id: newId(),
        organizationId: command.organizationId,
        projectId: command.projectId,
        number,
        type: command.type,
        title,
        storyPoints,
        reporterId: command.reporterId,
        rank: last ? BacklogRank.after(last) : BacklogRank.first(),
        createdAt,
      });
      await this.issues.add(issue);
      await this.activity.append([
        IssueCreatedEvent.of({
          id: newId(),
          organizationId: issue.organizationId,
          projectId: issue.projectId,
          issueId: issue.id,
          actorId: command.reporterId,
          occurredAt: createdAt,
        }),
      ]);
      return issue;
    });
  }
}
