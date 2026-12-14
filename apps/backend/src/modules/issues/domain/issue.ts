import { AcceptanceCriteria } from './acceptance-criteria.js';
import type { BacklogRank } from './backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from './issue-enums.js';
import type { IssueDescription } from './issue-description.js';
import { IssueLabels } from './issue-labels.js';
import type { IssueTitle } from './issue-title.js';
import {
  EpicCannotBeEstimatedError,
  EpicCannotHaveEpicError,
  EpicHasChildrenError,
  EpicNotFoundError,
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
  description: IssueDescription | null;
  acceptanceCriteria: AcceptanceCriteria;
  assigneeId: string | null;
  epicId: string | null;
  labelIds: IssueLabels;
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
>;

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
  static create(input: CreateIssueInput): Issue {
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
    });
  }

  /** Rebuilds a stored issue without checking the creation rules. */
  static restore(state: IssueState): Issue {
    return new Issue(state);
  }

  /** Gives the issue a new rank. */
  moveTo(rank: BacklogRank): void {
    this.state.rank = rank;
  }

  /**
   * Applies all given fields, then checks the epic rules for the final state.
   * When a rule fails, the issue stays as it was.
   * @param context.hasChildren whether the issue is the epic of other issues; needed only when the type changes
   * @throws EpicNotFoundError when `changes.epic` is not an epic
   * @throws EpicCannotBeEstimatedError when the final state is an epic with an estimate
   * @throws EpicCannotHaveEpicError when the final state is an epic with an epic
   * @throws EpicHasChildrenError when an epic with child issues changes its type
   */
  apply(changes: IssueChanges, context: { hasChildren: boolean }): void {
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

    if (
      this.state.type === IssueTypes.Epic &&
      next.type !== IssueTypes.Epic &&
      context.hasChildren
    ) {
      throw new EpicHasChildrenError('An epic with child issues cannot change its type');
    }
    if (next.type === IssueTypes.Epic && next.storyPoints !== null) {
      throw new EpicCannotBeEstimatedError('An epic cannot be estimated');
    }
    if (next.type === IssueTypes.Epic && next.epicId !== null) {
      throw new EpicCannotHaveEpicError('An epic cannot have an epic');
    }
    Object.assign(this.state, next);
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
}
