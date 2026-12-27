import { AcceptanceCriteria } from './acceptance-criteria.js';
import type { BacklogRank } from './backlog-rank.js';
import { IssueBlocker } from './issue-blocker.js';
import type { BlockReason } from './block-reason.js';
import {
  IssueContentChange,
  IssueFields,
  IssueLabelsChange,
  IssueValueChange,
  type IssueChange,
} from './issue-change.js';
import { IssuePriorities, IssueStatuses, IssueTypes, type BoardStatus } from './issue-enums.js';
import type { IssueDescription } from './issue-description.js';
import { IssueLabels } from './issue-labels.js';
import type { IssueTitle } from './issue-title.js';
import {
  BlockingIssueNotFoundError,
  EpicCannotBeEstimatedError,
  EpicCannotBeInSprintError,
  EpicCannotHaveEpicError,
  EpicHasChildrenError,
  EpicNotFoundError,
  IssueNotOnBoardError,
} from './issues.errors.js';
import type { StoryPoints } from './story-points.js';

export interface IssueState {
  id: string;
  organizationId: string;
  projectId: string;
  number: number;
  type: IssueTypes;
  title: IssueTitle;
  status: IssueStatuses;
  priority: IssuePriorities;
  storyPoints: StoryPoints | null;
  reporterId: string;
  rank: BacklogRank;
  sprintId: string | null;
  description: IssueDescription | null;
  acceptanceCriteria: AcceptanceCriteria;
  assigneeId: string | null;
  epicId: string | null;
  labelIds: IssueLabels;
  blocker: IssueBlocker | null;
  deletedAt: Date | null;
  completedAt: Date | null;
  statusChangedAt: Date;
}

export type CreateIssueInput = Omit<
  IssueState,
  | 'status'
  | 'priority'
  | 'description'
  | 'acceptanceCriteria'
  | 'assigneeId'
  | 'epicId'
  | 'labelIds'
  | 'blocker'
  | 'sprintId'
  | 'deletedAt'
  | 'completedAt'
  | 'statusChangedAt'
> & {
  /** The creation time, which the use case reads from the clock. */
  createdAt: Date;
};

/** An issue found by the use case as the epic of another issue. */
export interface EpicRef {
  id: string;
  type: IssueTypes;
}

/** Fields of an issue that one change can set. A missing field stays as it is. */
export interface IssueChanges {
  title?: IssueTitle;
  description?: IssueDescription | null;
  acceptanceCriteria?: AcceptanceCriteria;
  type?: IssueTypes;
  status?: IssueStatuses;
  priority?: IssuePriorities;
  storyPoints?: StoryPoints | null;
  assigneeId?: string | null;
  epic?: EpicRef | null;
  labels?: IssueLabels;
}

/** A unit of work in a project. A new issue is in the backlog with medium priority. */
export class Issue {
  private constructor(private readonly state: IssueState) {}

  /** @throws EpicCannotBeEstimatedError when an epic comes with an estimate */
  static create({ createdAt, ...input }: CreateIssueInput): Issue {
    if (input.type === IssueTypes.Epic && input.storyPoints !== null) {
      throw new EpicCannotBeEstimatedError('An epic cannot be estimated');
    }
    return new Issue({
      ...input,
      status: IssueStatuses.Backlog,
      priority: IssuePriorities.Medium,
      description: null,
      acceptanceCriteria: AcceptanceCriteria.empty(),
      assigneeId: null,
      epicId: null,
      labelIds: IssueLabels.empty(),
      blocker: null,
      sprintId: null,
      deletedAt: null,
      completedAt: null,
      statusChangedAt: createdAt,
    });
  }

  /** Rebuilds a stored issue without checking the creation rules. */
  static restore(state: IssueState): Issue {
    return new Issue(state);
  }

  /**
   * Puts the issue into a sprint, or into the backlog when `sprintId` is null, with a new rank.
   * @throws EpicCannotBeInSprintError when the issue is an epic and `sprintId` is set
   */
  placeIn(sprintId: string | null, rank: BacklogRank): void {
    if (sprintId !== null && this.state.type === IssueTypes.Epic) {
      throw new EpicCannotBeInSprintError('An epic cannot be in a sprint');
    }
    this.state.sprintId = sprintId;
    this.state.rank = rank;
  }

  /** Gives the issue a new rank. */
  moveTo(rank: BacklogRank): void {
    this.state.rank = rank;
  }

  /**
   * Blocks the issue, or replaces the reason and the blocking issue of a blocked one.
   * The use case checks that the blocking issue exists; the issue only knows its own id.
   * @returns false when the issue already had this blocker
   * @throws BlockingIssueNotFoundError when the issue is its own blocker
   */
  block(blocker: IssueBlocker): boolean {
    if (blocker.blockingIssueId === this.state.id) {
      throw new BlockingIssueNotFoundError('An issue cannot block itself');
    }
    if (this.state.blocker !== null && this.state.blocker.equals(blocker)) return false;
    this.state.blocker = blocker;
    return true;
  }

  /**
   * Blocks a free issue without a blocking issue. A blocked issue keeps its block.
   * @returns false when the issue was already blocked
   */
  blockIfFree(reason: BlockReason): boolean {
    if (this.state.blocker !== null) return false;
    return this.block(IssueBlocker.of(reason, null));
  }

  /** @returns whether the issue is in the sprint and its work is not finished */
  isOpenInSprint(sprintId: string): boolean {
    return this.state.sprintId === sprintId && this.state.status !== IssueStatuses.Done;
  }

  /** Marks the issue as deleted. Adapters do not return deleted issues, so this runs once. */
  delete(at: Date): void {
    this.state.deletedAt = at;
  }

  /** @returns false when the issue was not blocked */
  unblock(): boolean {
    if (this.state.blocker === null) return false;
    this.state.blocker = null;
    return true;
  }

  /**
   * Applies all given fields, then checks the epic rules for the final state.
   * When a rule fails, the issue stays as it was.
   * @returns one change for each field whose value is new, in the fixed order of fields
   * @param context.hasChildren whether the issue is the epic of other issues; needed only when the type changes
   * @param context.now the time of the change; a new status records it, and done also takes it as the completion time
   * @throws EpicNotFoundError when `changes.epic` is not an epic
   * @throws EpicCannotBeInSprintError when the final state is an epic in a sprint; checked before the other epic rules
   * @throws EpicCannotBeEstimatedError when the final state is an epic with an estimate
   * @throws EpicCannotHaveEpicError when the final state is an epic with an epic
   * @throws EpicHasChildrenError when an epic with child issues changes its type
   */
  apply(changes: IssueChanges, context: { hasChildren: boolean; now: Date }): IssueChange[] {
    if (changes.epic && changes.epic.type !== IssueTypes.Epic) {
      throw new EpicNotFoundError('The issue chosen as the epic is not an epic');
    }
    const next: IssueState = { ...this.state };
    if (changes.title !== undefined) next.title = changes.title;
    if (changes.description !== undefined) next.description = changes.description;
    if (changes.acceptanceCriteria !== undefined) {
      next.acceptanceCriteria = changes.acceptanceCriteria;
    }
    if (changes.type !== undefined) next.type = changes.type;
    if (changes.status !== undefined) next.status = changes.status;
    if (changes.priority !== undefined) next.priority = changes.priority;
    if (changes.storyPoints !== undefined) next.storyPoints = changes.storyPoints;
    if (changes.assigneeId !== undefined) next.assigneeId = changes.assigneeId;
    if (changes.epic !== undefined) next.epicId = changes.epic === null ? null : changes.epic.id;
    if (changes.labels !== undefined) next.labelIds = changes.labels;
    if (next.status !== this.state.status) {
      next.completedAt = next.status === IssueStatuses.Done ? context.now : null;
      next.statusChangedAt = context.now;
    }

    if (
      this.state.type === IssueTypes.Epic &&
      next.type !== IssueTypes.Epic &&
      context.hasChildren
    ) {
      throw new EpicHasChildrenError('An epic with child issues cannot change its type');
    }
    if (next.type === IssueTypes.Epic && next.sprintId !== null) {
      throw new EpicCannotBeInSprintError('An issue of a sprint cannot become an epic');
    }
    if (next.type === IssueTypes.Epic && next.storyPoints !== null) {
      throw new EpicCannotBeEstimatedError('An epic cannot be estimated');
    }
    if (next.type === IssueTypes.Epic && next.epicId !== null) {
      throw new EpicCannotHaveEpicError('An epic cannot have an epic');
    }
    const result = this.changesTo(next);
    Object.assign(this.state, next);
    return result;
  }

  /**
   * Moves the issue to a board column. Only an issue of the active sprint can move.
   * @param context.activeSprintId the active sprint of the project, or null when there is none
   * @returns the status change, or an empty list when the issue already has the status
   * @throws IssueNotOnBoardError when the issue is not in the active sprint
   */
  moveOnBoard(
    status: BoardStatus,
    context: { activeSprintId: string | null; now: Date },
  ): IssueChange[] {
    if (context.activeSprintId === null || this.state.sprintId !== context.activeSprintId) {
      throw new IssueNotOnBoardError('The issue is not in the active sprint');
    }
    return this.apply({ status }, { hasChildren: false, now: context.now });
  }

  private changesTo(next: IssueState): IssueChange[] {
    const prev = this.state;
    const result: IssueChange[] = [];
    if (!prev.title.equals(next.title)) {
      result.push(new IssueValueChange(IssueFields.Title, prev.title.value, next.title.value));
    }
    const sameDescription =
      prev.description === null || next.description === null
        ? prev.description === next.description
        : prev.description.equals(next.description);
    if (!sameDescription) result.push(new IssueContentChange(IssueFields.Description));
    if (!prev.acceptanceCriteria.equals(next.acceptanceCriteria)) {
      result.push(new IssueContentChange(IssueFields.AcceptanceCriteria));
    }
    if (prev.type !== next.type) {
      result.push(new IssueValueChange(IssueFields.Type, prev.type, next.type));
    }
    if (prev.status !== next.status) {
      result.push(new IssueValueChange(IssueFields.Status, prev.status, next.status));
    }
    if (prev.priority !== next.priority) {
      result.push(new IssueValueChange(IssueFields.Priority, prev.priority, next.priority));
    }
    const sameEstimate =
      prev.storyPoints === null || next.storyPoints === null
        ? prev.storyPoints === next.storyPoints
        : prev.storyPoints.equals(next.storyPoints);
    if (!sameEstimate) {
      result.push(
        new IssueValueChange(
          IssueFields.StoryPoints,
          prev.storyPoints?.value ?? null,
          next.storyPoints?.value ?? null,
        ),
      );
    }
    if (prev.assigneeId !== next.assigneeId) {
      result.push(new IssueValueChange(IssueFields.Assignee, prev.assigneeId, next.assigneeId));
    }
    if (prev.epicId !== next.epicId) {
      result.push(new IssueValueChange(IssueFields.Epic, prev.epicId, next.epicId));
    }
    if (!prev.labelIds.equals(next.labelIds)) {
      result.push(
        new IssueLabelsChange(
          next.labelIds.without(prev.labelIds),
          prev.labelIds.without(next.labelIds),
        ),
      );
    }
    return result;
  }

  /** @returns the key `{projectKey}-{number}`; the project key never changes, so neither does this */
  key(projectKey: string): string {
    return `${projectKey}-${this.state.number}`;
  }

  get id(): string {
    return this.state.id;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get projectId(): string {
    return this.state.projectId;
  }
  get number(): number {
    return this.state.number;
  }
  get type(): IssueTypes {
    return this.state.type;
  }
  get title(): IssueTitle {
    return this.state.title;
  }
  get status(): IssueStatuses {
    return this.state.status;
  }
  get priority(): IssuePriorities {
    return this.state.priority;
  }
  get storyPoints(): StoryPoints | null {
    return this.state.storyPoints;
  }
  get reporterId(): string {
    return this.state.reporterId;
  }
  get rank(): BacklogRank {
    return this.state.rank;
  }
  get sprintId(): string | null {
    return this.state.sprintId;
  }
  get description(): IssueDescription | null {
    return this.state.description;
  }
  get acceptanceCriteria(): AcceptanceCriteria {
    return this.state.acceptanceCriteria;
  }
  get assigneeId(): string | null {
    return this.state.assigneeId;
  }
  get epicId(): string | null {
    return this.state.epicId;
  }
  get labelIds(): IssueLabels {
    return this.state.labelIds;
  }
  get blocker(): IssueBlocker | null {
    return this.state.blocker;
  }
  get deletedAt(): Date | null {
    return this.state.deletedAt;
  }
  /** The time the issue last entered done; null while it is in another status. */
  get completedAt(): Date | null {
    return this.state.completedAt;
  }
  /** The time of the last status change; the creation time of an issue that never changed it. */
  get statusChangedAt(): Date {
    return this.state.statusChangedAt;
  }
}
