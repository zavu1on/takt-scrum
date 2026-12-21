import { IssueAlreadyInSprintScopeError, IssueNotInSprintScopeError } from './sprints.errors.js';

/** How an issue left the scope of a sprint. */
export enum SprintScopeOutcomes {
  Done = 'done',
  CarriedOver = 'carried_over',
  Removed = 'removed',
}

export interface SprintScopeItemState {
  sprintId: string;
  issueId: string;
  organizationId: string;
  addedAt: Date;
  removedAt: Date | null;
  committed: boolean;
  pointsAtAdd: number | null;
  outcome: SprintScopeOutcomes | null;
}

export interface AddAfterStartInput {
  sprintId: string;
  issueId: string;
  organizationId: string;
  points: number | null;
  at: Date;
}

/** The membership of one issue in the scope of one sprint. */
export class SprintScopeItem {
  private constructor(private readonly state: SprintScopeItemState) {}

  /** Creates the record of an issue that joined an active sprint; it was not in the commitment. */
  static addAfterStart(input: AddAfterStartInput): SprintScopeItem {
    return new SprintScopeItem({
      sprintId: input.sprintId,
      issueId: input.issueId,
      organizationId: input.organizationId,
      addedAt: input.at,
      removedAt: null,
      committed: false,
      pointsAtAdd: input.points,
      outcome: null,
    });
  }

  /** Restores a stored record. */
  static restore(state: SprintScopeItemState): SprintScopeItem {
    return new SprintScopeItem({ ...state });
  }

  /** @throws IssueNotInSprintScopeError when the issue is already removed */
  remove(at: Date): void {
    if (this.state.removedAt !== null) {
      throw new IssueNotInSprintScopeError('The issue is not in the sprint scope');
    }
    this.state.removedAt = at;
    this.state.outcome = SprintScopeOutcomes.Removed;
  }

  /**
   * Brings a removed issue back. The first addition, its estimate and the commitment flag stay.
   * @throws IssueAlreadyInSprintScopeError when the issue is not removed
   */
  readd(): void {
    if (this.state.removedAt === null) {
      throw new IssueAlreadyInSprintScopeError('The issue is already in the sprint scope');
    }
    this.state.removedAt = null;
    this.state.outcome = null;
  }

  get sprintId(): string {
    return this.state.sprintId;
  }
  get issueId(): string {
    return this.state.issueId;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get addedAt(): Date {
    return this.state.addedAt;
  }
  get removedAt(): Date | null {
    return this.state.removedAt;
  }
  get committed(): boolean {
    return this.state.committed;
  }
  get pointsAtAdd(): number | null {
    return this.state.pointsAtAdd;
  }
  get outcome(): SprintScopeOutcomes | null {
    return this.state.outcome;
  }
}
