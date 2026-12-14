import type { BacklogRank } from './backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from './issue-enums.js';
import type { IssueTitle } from './issue-title.js';
import { EpicCannotBeEstimatedError } from './issues.errors.js';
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
}

export type CreateIssueInput = Omit<IssueState, 'status' | 'priority'>;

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
}
