import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import {
  IssueAddedToSprintEvent,
  IssueRemovedFromSprintEvent,
  type IssueEvent,
  type IssueEventBase,
} from '../../domain/issue-event.js';
import { SprintMove } from '../../domain/sprint-move.js';
import { IssueRefById } from '../../domain/issue-ref.js';
import {
  AnchorIssueNotFoundError,
  IssueCannotFollowItselfError,
  IssueNotFoundError,
  SprintNotFoundError,
} from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';
import { SprintScope } from '../ports/sprint-scope.js';

export interface MoveIssueInBacklogCommand {
  organizationId: string;
  projectId: string;
  issueId: string;
  /** The planned sprint to put the issue in, or its current active sprint; `null` puts it in the backlog. */
  sprintId: string | null;
  /** The issue to put this one right after; `null` puts it at the top of the backlog. */
  afterIssueId: string | null;
  /** The current user, the author of the scope change and the history entries. */
  actorUserId: string;
}

/**
 * Puts an issue right after another one in a section (the backlog, a planned sprint or the active sprint),
 * changing only the rank and the sprint of that issue.
 */
@Injectable()
export class MoveIssueInBacklogUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly sprints: BacklogSprints,
    private readonly sprintScope: SprintScope,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * The project row is locked first: the history events reference it, and removing a project
   * member locks that row before the issue rows.
   * The backlog lock comes next, the same one that creating an issue takes. Moves and creations
   * of the project then run one after another and read the ranks of the previous one.
   * The row of the moved issue is locked next, the same order as deleting an issue.
   * @throws IssueCannotFollowItselfError when the anchor is the issue itself
   * @throws IssueNotFoundError when the issue is not in the project
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotPlannedError when the target sprint is completed
   * @throws AnchorIssueNotFoundError when the anchor is not in the target section
   * @throws EpicCannotBeInSprintError when the issue is an epic and the sprint is set
   */
  async execute(command: MoveIssueInBacklogCommand): Promise<void> {
    if (command.afterIssueId === command.issueId) {
      throw new IssueCannotFollowItselfError('An issue cannot be put after itself');
    }
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      await this.issues.lockBacklog(command.projectId);
      // The row lock keeps a concurrent type change from turning the issue into an epic mid-move.
      const issue = await this.issues.findByRefForUpdate(
        command.projectId,
        new IssueRefById(command.issueId),
      );
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      const target =
        command.sprintId === null
          ? null
          : await this.sprints.findSprint(command.projectId, command.sprintId);
      if (command.sprintId !== null && target === null) {
        throw new SprintNotFoundError('The sprint is not found in the project');
      }
      const current =
        issue.sprintId === null
          ? null
          : await this.sprints.findSprint(command.projectId, issue.sprintId);
      const move = SprintMove.between(current, target);
      move.assertAllowed();

      let lower: BacklogRank | null = null;
      if (command.afterIssueId !== null) {
        const anchor = await this.issues.findInProject(command.projectId, command.afterIssueId);
        if (anchor === null || anchor.sprintId !== command.sprintId) {
          throw new AnchorIssueNotFoundError('The anchor issue is not found in the project');
        }
        lower = anchor.rank;
      }
      const upper = await this.issues.nextBacklogRank(command.projectId, lower, issue.id);

      const isAfterLower = lower === null || issue.rank.compareTo(lower) > 0;
      const isBeforeUpper = upper === null || issue.rank.compareTo(upper) < 0;
      if (issue.sprintId === command.sprintId && isAfterLower && isBeforeUpper) return;

      const fromSprintId = issue.sprintId;
      issue.placeIn(command.sprintId, BacklogRank.between(lower, upper));
      await this.issues.updatePlacement(issue);

      // One time for the scope change and the history entry, so that both tell the same story.
      const at = this.clock.now();
      const points = issue.storyPoints?.value ?? null;
      const scope = {
        organizationId: command.organizationId,
        projectId: command.projectId,
        issueId: issue.id,
        actorUserId: command.actorUserId,
        at,
      };
      const base: IssueEventBase = {
        id: newId(),
        organizationId: command.organizationId,
        projectId: command.projectId,
        issueId: issue.id,
        actorId: command.actorUserId,
        occurredAt: at,
      };
      const events: IssueEvent[] = [];
      const left = move.leftActiveSprint();
      if (left !== null) {
        await this.sprintScope.issueRemoved({ ...scope, sprintId: left.id, points });
        events.push(IssueRemovedFromSprintEvent.of(base, { id: left.id, name: left.name }));
      }
      const entered = move.enteredActiveSprint();
      if (entered !== null) {
        await this.sprintScope.issueAdded({ ...scope, sprintId: entered.id, points });
        events.push(
          IssueAddedToSprintEvent.of(
            { ...base, id: newId() },
            { id: entered.id, name: entered.name },
          ),
        );
      }
      if (events.length > 0) await this.activity.append(events);
      if (fromSprintId === issue.sprintId) return;
      await this.actions.notify({
        kind: 'issueSprintChanged',
        organizationId: command.organizationId,
        projectId: command.projectId,
        issueId: issue.id,
        actorUserId: command.actorUserId,
        occurredAt: at,
        fromSprintId,
        toSprintId: issue.sprintId,
      });
    });
  }
}
