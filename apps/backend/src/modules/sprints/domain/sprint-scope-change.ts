/** What happened to the scope of an active sprint. */
export enum SprintScopeChangeKinds {
  Added = 'added',
  Removed = 'removed',
  EstimateChanged = 'estimate_changed',
}

export interface SprintScopeChangeBase {
  id: string;
  organizationId: string;
  sprintId: string;
  issueId: string;
  actorId: string;
  occurredAt: Date;
}

/** One entry of the scope log of a sprint, with the estimate before and after the change. */
export abstract class SprintScopeChange {
  abstract readonly kind: SprintScopeChangeKinds;

  protected constructor(
    base: SprintScopeChangeBase,
    readonly pointsBefore: number | null,
    readonly pointsAfter: number | null,
  ) {
    this.id = base.id;
    this.organizationId = base.organizationId;
    this.sprintId = base.sprintId;
    this.issueId = base.issueId;
    this.actorId = base.actorId;
    this.occurredAt = base.occurredAt;
  }

  readonly id: string;
  readonly organizationId: string;
  readonly sprintId: string;
  readonly issueId: string;
  readonly actorId: string;
  readonly occurredAt: Date;
}

/** An issue joined the sprint; the kind tells it from an estimate change when the estimate is empty. */
export class IssueAddedToSprint extends SprintScopeChange {
  readonly kind = SprintScopeChangeKinds.Added;

  static of(base: SprintScopeChangeBase, points: number | null): IssueAddedToSprint {
    return new IssueAddedToSprint(base, null, points);
  }
}

export class IssueRemovedFromSprint extends SprintScopeChange {
  readonly kind = SprintScopeChangeKinds.Removed;

  static of(base: SprintScopeChangeBase, points: number | null): IssueRemovedFromSprint {
    return new IssueRemovedFromSprint(base, points, null);
  }
}

export class IssueEstimateChangedInSprint extends SprintScopeChange {
  readonly kind = SprintScopeChangeKinds.EstimateChanged;

  static of(
    base: SprintScopeChangeBase,
    from: number | null,
    to: number | null,
  ): IssueEstimateChangedInSprint {
    return new IssueEstimateChangedInSprint(base, from, to);
  }
}
