import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { AcceptanceCriteria } from '../../domain/acceptance-criteria.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import { IssueDescription } from '../../domain/issue-description.js';
import { type IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import { IssueLabels } from '../../domain/issue-labels.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueTitle } from '../../domain/issue-title.js';
import {
  IssueFields,
  IssueLabelsChange,
  IssueValueChange,
  type IssueChange,
} from '../../domain/issue-change.js';
import { IssueUpdatedEvent, type IssueEventSnapshots } from '../../domain/issue-event.js';
import type { Issue, IssueChanges } from '../../domain/issue.js';
import {
  AssigneeNotEligibleError,
  EpicNotFoundError,
  IssueNotFoundError,
  LabelNotFoundError,
} from '../../domain/issues.errors.js';
import { StoryPoints } from '../../domain/story-points.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { AssigneePolicy } from '../ports/assignee-policy.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { LabelRepository } from '../ports/label.repository.js';
import { ProjectLock } from '../ports/project-lock.js';
import { SprintScope } from '../ports/sprint-scope.js';

/** Fields of one change as the request carries them. A missing field stays as it is. */
export interface UpdateIssueFields {
  title?: string;
  description?: unknown;
  acceptanceCriteria?: { text: string; done: boolean }[];
  type?: IssueTypes;
  status?: IssueStatuses;
  priority?: IssuePriorities;
  storyPoints?: number | null;
  assigneeId?: string | null;
  epicId?: string | null;
  labelIds?: string[];
}

export interface UpdateIssueCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  /** The current user, the author of the history events. */
  actorUserId: string;
  changes: UpdateIssueFields;
}

/** Changes the fields of an issue that the request names, all or none. */
@Injectable()
export class UpdateIssueUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly labels: LabelRepository,
    private readonly assignees: AssigneePolicy,
    private readonly sprints: BacklogSprints,
    private readonly sprintScope: SprintScope,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * The locks go from the referenced row to the referencing one: the project row `FOR SHARE`,
   * the backlog of the project when the status changes to a status other than done, the epic row
   * `FOR SHARE`, then the issue row `FOR UPDATE`. `DeleteIssueUseCase` locks in the same
   * direction, so they never wait for each other.
   * The project is locked on every change: the history event references the project row, and
   * taking the right to be an assignee away locks that row before the issue rows.
   * @throws IssueNotFoundError when the project has no issue with this reference
   * @throws AssigneeNotEligibleError when the assignee is not a Lead or a Member of the project
   * @throws EpicNotFoundError when the epic is not an epic of the project
   * @throws LabelNotFoundError when a label is not a label of the project
   * @throws EpicHasChildrenError, EpicCannotBeEstimatedError, EpicCannotHaveEpicError when the epic rules break
   * @throws InvalidIssueTitleError, InvalidStoryPointsError, InvalidIssueDescriptionError,
   * InvalidAcceptanceCriteriaError, InvalidIssueLabelsError when a field is invalid
   */
  async execute(command: UpdateIssueCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const { changes } = command;
    const checked = this.checkFields(changes);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      if (typeof changes.assigneeId === 'string') {
        const eligible = await this.assignees.isEligible(
          command.organizationId,
          command.projectId,
          changes.assigneeId,
        );
        if (!eligible) {
          throw new AssigneeNotEligibleError('The user cannot be assigned in this project');
        }
      }
      // A move out of done may change the place of the issue. The backlog is locked before the
      // issue rows, in the order of the deletion of an issue.
      if (changes.status !== undefined && changes.status !== IssueStatuses.Done) {
        await this.issues.lockBacklog(command.projectId);
      }
      // The epic is locked before the issue, because deleting the epic locks it first.
      const epic =
        typeof changes.epicId === 'string'
          ? await this.issues.findEpicForShare(command.projectId, changes.epicId)
          : null;
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      if (typeof changes.epicId === 'string') {
        if (epic === null) throw new EpicNotFoundError('The epic is not found in the project');
        checked.epic = epic;
      }
      if (checked.labels !== undefined) {
        const ids = checked.labels.ids;
        if ((await this.labels.findInProject(command.projectId, ids)).length !== ids.length) {
          throw new LabelNotFoundError('A label is not found in the project');
        }
      }
      const changesType = changes.type !== undefined && changes.type !== IssueTypes.Epic;
      const hasChildren =
        issue.type === IssueTypes.Epic && changesType
          ? await this.issues.hasChildren(issue.id)
          : false;

      const occurredAt = this.clock.now();
      const applied = issue.apply(checked, { hasChildren, now: occurredAt });
      await this.issues.save(issue);
      if (applied.length === 0) return;
      await this.leaveCompletedSprint(command.projectId, issue, applied);

      const snapshots = await this.loadSnapshots(command, applied);
      await this.recordEstimateChange(command, issue, applied, occurredAt);
      await this.activity.append(
        applied.map((change) =>
          IssueUpdatedEvent.fromChange(change, snapshots, {
            id: newId(),
            organizationId: issue.organizationId,
            projectId: issue.projectId,
            issueId: issue.id,
            actorId: command.actorUserId,
            occurredAt,
          }),
        ),
      );
      await this.reportAction(command, issue, applied, occurredAt);
    });
  }

  /** Tells the other contexts about a new status, assignee, estimate or title. */
  private async reportAction(
    command: UpdateIssueCommand,
    issue: Issue,
    applied: readonly IssueChange[],
    occurredAt: Date,
  ): Promise<void> {
    const changeOf = (field: IssueFields) =>
      applied.find(
        (change): change is IssueValueChange =>
          change instanceof IssueValueChange && change.field === field,
      );
    const status = changeOf(IssueFields.Status);
    const assignee = changeOf(IssueFields.Assignee);
    const assigned = assignee !== undefined && assignee.to !== null;
    const reportable =
      status !== undefined ||
      assignee !== undefined ||
      changeOf(IssueFields.StoryPoints) !== undefined ||
      changeOf(IssueFields.Title) !== undefined;
    if (!reportable) return;
    await this.actions.notify({
      kind: 'issueChanged',
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      issueId: issue.id,
      actorUserId: command.actorUserId,
      occurredAt,
      sprintId: issue.sprintId,
      assigneeId: issue.assigneeId,
      assigned,
      statusChange:
        status === undefined
          ? null
          : { from: status.from as IssueStatuses, to: status.to as IssueStatuses },
    });
  }

  /**
   * An issue that leaves done in a completed sprint goes to the top of the backlog. The result
   * of the sprint stays as it is. The caller holds the backlog lock.
   */
  private async leaveCompletedSprint(
    projectId: string,
    issue: Issue,
    applied: readonly IssueChange[],
  ): Promise<void> {
    const leftDone = applied.some(
      (change) =>
        change instanceof IssueValueChange &&
        change.field === IssueFields.Status &&
        change.from === IssueStatuses.Done,
    );
    if (!leftDone || issue.sprintId === null) return;
    const sprint = await this.sprints.findSprint(projectId, issue.sprintId);
    if (sprint?.status !== 'completed') return;
    // A rank below all ranks of the project is at the top of the backlog.
    const first = await this.issues.firstBacklogRank(projectId);
    issue.placeIn(null, BacklogRank.before(first, 1)[0]!);
    await this.issues.updatePlacement(issue);
  }

  /** Writes a change of the estimate into the scope history when the issue is in the active sprint. */
  private async recordEstimateChange(
    command: UpdateIssueCommand,
    issue: Issue,
    applied: readonly IssueChange[],
    at: Date,
  ): Promise<void> {
    const estimate = applied.find(
      (change): change is IssueValueChange =>
        change instanceof IssueValueChange && change.field === IssueFields.StoryPoints,
    );
    if (estimate === undefined || issue.sprintId === null) return;
    const sprint = await this.sprints.findSprint(command.projectId, issue.sprintId);
    if (sprint === null || sprint.status !== 'active') return;
    await this.sprintScope.estimateChanged({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      sprintId: sprint.id,
      issueId: issue.id,
      actorUserId: command.actorUserId,
      at,
      from: estimate.from as number | null,
      to: estimate.to as number | null,
    });
  }

  /** Reads the epics and labels that the changes name, as they are now. */
  private async loadSnapshots(
    command: UpdateIssueCommand,
    applied: readonly IssueChange[],
  ): Promise<IssueEventSnapshots> {
    const epicIds: string[] = [];
    const labelIds: string[] = [];
    for (const change of applied) {
      if (change instanceof IssueValueChange && change.field === IssueFields.Epic) {
        for (const id of [change.from, change.to]) if (typeof id === 'string') epicIds.push(id);
      }
      if (change instanceof IssueLabelsChange) labelIds.push(...change.added, ...change.removed);
    }
    const [epics, labels] = await Promise.all([
      this.issues.findEpicSummaries(command.projectId, epicIds),
      this.labels.findInProject(command.projectId, labelIds),
    ]);
    return {
      epics: epics.map((epic) => ({
        id: epic.id,
        key: `${command.projectKey}-${epic.number}`,
        title: epic.title,
      })),
      labels: labels.map((label) => ({ id: label.id, name: label.name.value, color: label.color })),
    };
  }

  /** Turns the fields into value objects, which check them. */
  private checkFields(changes: UpdateIssueFields): IssueChanges {
    const checked: IssueChanges = {};
    if (changes.title !== undefined) checked.title = IssueTitle.of(changes.title);
    if (changes.description !== undefined) {
      checked.description =
        changes.description === null ? null : IssueDescription.of(changes.description);
    }
    if (changes.acceptanceCriteria !== undefined) {
      checked.acceptanceCriteria = AcceptanceCriteria.of(changes.acceptanceCriteria);
    }
    if (changes.type !== undefined) checked.type = changes.type;
    if (changes.status !== undefined) checked.status = changes.status;
    if (changes.priority !== undefined) checked.priority = changes.priority;
    if (changes.storyPoints !== undefined) {
      checked.storyPoints =
        changes.storyPoints === null ? null : StoryPoints.of(changes.storyPoints);
    }
    if (changes.assigneeId !== undefined) checked.assigneeId = changes.assigneeId;
    if (changes.epicId === null) checked.epic = null;
    if (changes.labelIds !== undefined) checked.labels = IssueLabels.of(changes.labelIds);
    return checked;
  }
}
