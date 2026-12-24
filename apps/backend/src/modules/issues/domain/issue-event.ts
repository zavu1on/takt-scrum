import { DomainError } from '../../../shared/domain/domain-error.js';
import {
  IssueFields,
  IssueLabelsChange,
  IssueValueChange,
  type IssueChange,
  type IssueContentField,
  type IssueValueField,
} from './issue-change.js';

export enum IssueEventTypes {
  IssueCreated = 'issue_created',
  IssueUpdated = 'issue_updated',
  IssueBlocked = 'issue_blocked',
  IssueUnblocked = 'issue_unblocked',
  IssueDeleted = 'issue_deleted',
  IssueSprintAdded = 'issue_sprint_added',
  IssueSprintRemoved = 'issue_sprint_removed',
}

/** The epic as it was when the issue changed. The title is not updated when the epic is renamed. */
export interface EpicSnapshot {
  id: string;
  key: string;
  title: string;
}

/** A label as it was when the issue changed. */
export interface LabelSnapshot {
  id: string;
  name: string;
  color: string;
}

/** Snapshots that `IssueUpdatedEvent.fromChange` looks the epic and the labels up in. */
export interface IssueEventSnapshots {
  epics: readonly EpicSnapshot[];
  labels: readonly LabelSnapshot[];
}

export interface IssueEventBase {
  id: string;
  organizationId: string;
  projectId: string;
  issueId: string;
  actorId: string;
  occurredAt: Date;
}

/** Something that happened to an issue, with the user who did it. */
export abstract class IssueEvent {
  abstract readonly type: IssueEventTypes;

  protected constructor(
    readonly id: string,
    readonly organizationId: string,
    readonly projectId: string,
    readonly issueId: string,
    readonly actorId: string,
    readonly occurredAt: Date,
  ) {}
}

export class IssueCreatedEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueCreated;

  static of(base: IssueEventBase): IssueCreatedEvent {
    return new IssueCreatedEvent(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }
}

/** The blocking issue as it was when the block was set. The title is not updated later. */
export interface BlockingIssueSnapshot {
  id: string;
  key: string;
  title: string;
}

/** The issue was blocked, or the reason or the blocking issue of its block changed. */
export class IssueBlockedEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueBlocked;

  private constructor(
    base: IssueEventBase,
    readonly reason: string,
    readonly blockingIssue: BlockingIssueSnapshot | null,
  ) {
    super(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }

  static of(
    base: IssueEventBase,
    reason: string,
    blockingIssue: BlockingIssueSnapshot | null,
  ): IssueBlockedEvent {
    return new IssueBlockedEvent(base, reason, blockingIssue);
  }
}

export class IssueUnblockedEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueUnblocked;

  static of(base: IssueEventBase): IssueUnblockedEvent {
    return new IssueUnblockedEvent(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }
}

export class IssueDeletedEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueDeleted;

  static of(base: IssueEventBase): IssueDeletedEvent {
    return new IssueDeletedEvent(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }
}

/** The sprint as it was when the issue entered or left it. The name is not updated later. */
export interface SprintSnapshot {
  id: string;
  name: string;
}

/** The issue joined the active sprint after its start. */
export class IssueAddedToSprintEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueSprintAdded;

  private constructor(
    base: IssueEventBase,
    readonly sprint: SprintSnapshot,
  ) {
    super(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }

  static of(base: IssueEventBase, sprint: SprintSnapshot): IssueAddedToSprintEvent {
    return new IssueAddedToSprintEvent(base, sprint);
  }
}

/** The issue left the active sprint. */
export class IssueRemovedFromSprintEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueSprintRemoved;

  private constructor(
    base: IssueEventBase,
    readonly sprint: SprintSnapshot,
  ) {
    super(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }

  static of(base: IssueEventBase, sprint: SprintSnapshot): IssueRemovedFromSprintEvent {
    return new IssueRemovedFromSprintEvent(base, sprint);
  }
}

/** A change of one field as the event keeps it. */
export abstract class IssueEventChange {
  abstract readonly field: IssueFields;
}

/** Plain value; for the assignee, `from` and `to` are user ids. */
export class IssueEventValueChange extends IssueEventChange {
  constructor(
    readonly field: IssueValueField,
    readonly from: string | number | null,
    readonly to: string | number | null,
  ) {
    super();
  }
}

export class IssueEventEpicChange extends IssueEventChange {
  readonly field = IssueFields.Epic;

  constructor(
    readonly from: EpicSnapshot | null,
    readonly to: EpicSnapshot | null,
  ) {
    super();
  }
}

export class IssueEventLabelsChange extends IssueEventChange {
  readonly field = IssueFields.Labels;

  constructor(
    readonly added: readonly LabelSnapshot[],
    readonly removed: readonly LabelSnapshot[],
  ) {
    super();
  }
}

export class IssueEventContentChange extends IssueEventChange {
  constructor(readonly field: IssueContentField) {
    super();
  }
}

export class MissingSnapshotError extends DomainError {}

export class IssueUpdatedEvent extends IssueEvent {
  readonly type = IssueEventTypes.IssueUpdated;

  private constructor(
    base: IssueEventBase,
    readonly change: IssueEventChange,
  ) {
    super(
      base.id,
      base.organizationId,
      base.projectId,
      base.issueId,
      base.actorId,
      base.occurredAt,
    );
  }

  /** Rebuilds a stored event. */
  static restore(base: IssueEventBase, change: IssueEventChange): IssueUpdatedEvent {
    return new IssueUpdatedEvent(base, change);
  }

  /**
   * @throws MissingSnapshotError when the epic or a label of the change has no snapshot
   */
  static fromChange(
    change: IssueChange,
    snapshots: IssueEventSnapshots,
    base: IssueEventBase,
  ): IssueUpdatedEvent {
    if (change instanceof IssueLabelsChange) {
      const find = (id: string) => {
        const label = snapshots.labels.find((l) => l.id === id);
        if (label === undefined) throw new MissingSnapshotError(`No snapshot of label ${id}`);
        return label;
      };
      return new IssueUpdatedEvent(
        base,
        new IssueEventLabelsChange(change.added.map(find), change.removed.map(find)),
      );
    }
    if (change instanceof IssueValueChange) {
      if (change.field === IssueFields.Epic) {
        const find = (id: string | number | null) => {
          if (id === null) return null;
          const epic = snapshots.epics.find((e) => e.id === id);
          if (epic === undefined) throw new MissingSnapshotError(`No snapshot of epic ${id}`);
          return epic;
        };
        return new IssueUpdatedEvent(
          base,
          new IssueEventEpicChange(find(change.from), find(change.to)),
        );
      }
      return new IssueUpdatedEvent(
        base,
        new IssueEventValueChange(change.field, change.from, change.to),
      );
    }
    return new IssueUpdatedEvent(
      base,
      new IssueEventContentChange(change.field as IssueContentField),
    );
  }
}
