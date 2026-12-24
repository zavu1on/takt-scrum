/** Which action on an issue can lead to notifications. */
export enum NotifiableActionKinds {
  IssueChanged = 'issue_changed',
  CommentAdded = 'comment_added',
  MentionsAdded = 'mentions_added',
}

/** Fields that every action on an issue has. */
export interface ActionOnIssue {
  organizationId: string;
  projectId: string;
  issueId: string;
  /** The user who did the action. */
  actorUserId: string;
  occurredAt: Date;
}

export interface StatusChange {
  from: string;
  to: string;
}

export interface IssueChangedInput extends ActionOnIssue {
  /** The assignee after the change. */
  assigneeId: string | null;
  /** True when the action made another user the assignee. */
  assigned: boolean;
  statusChange: StatusChange | null;
}

export interface MentionsAddedInput extends ActionOnIssue {
  commentId: string;
  /** Only the members whom the comment did not mention before the edit. */
  mentionedUserIds: readonly string[];
}

export interface CommentAddedInput extends ActionOnIssue {
  commentId: string;
  /** The assignee of the issue at the time of the comment. */
  assigneeId: string | null;
  /** The members of the project whom the comment mentions. */
  mentionedUserIds: readonly string[];
}

/** One whole action that can lead to notifications. */
export abstract class NotifiableAction {
  abstract readonly kind: NotifiableActionKinds;
  readonly organizationId: string;
  readonly projectId: string;
  readonly issueId: string;
  readonly actorUserId: string;
  readonly occurredAt: Date;

  protected constructor(input: ActionOnIssue) {
    this.organizationId = input.organizationId;
    this.projectId = input.projectId;
    this.issueId = input.issueId;
    this.actorUserId = input.actorUserId;
    this.occurredAt = input.occurredAt;
  }
}

/** A change that assigned the issue or changed its status. */
export class IssueChanged extends NotifiableAction {
  readonly kind = NotifiableActionKinds.IssueChanged;
  readonly assigneeId: string | null;
  readonly assigned: boolean;
  readonly statusChange: StatusChange | null;

  private constructor(input: IssueChangedInput) {
    super(input);
    this.assigneeId = input.assigneeId;
    this.assigned = input.assigned;
    this.statusChange = input.statusChange;
  }

  static of(input: IssueChangedInput): IssueChanged {
    return new IssueChanged(input);
  }
}

/** An action on a comment that can mention members. */
export abstract class MentioningAction extends NotifiableAction {
  readonly commentId: string;
  readonly mentionedUserIds: readonly string[];

  protected constructor(input: MentionsAddedInput) {
    super(input);
    this.commentId = input.commentId;
    this.mentionedUserIds = input.mentionedUserIds;
  }
}

/** A new comment of an issue. */
export class CommentAdded extends MentioningAction {
  readonly kind = NotifiableActionKinds.CommentAdded;
  readonly assigneeId: string | null;

  private constructor(input: CommentAddedInput) {
    super(input);
    this.assigneeId = input.assigneeId;
  }

  static of(input: CommentAddedInput): CommentAdded {
    return new CommentAdded(input);
  }
}

/** An edit of a comment that mentions members whom it did not mention before. */
export class MentionsAdded extends MentioningAction {
  readonly kind = NotifiableActionKinds.MentionsAdded;

  private constructor(input: MentionsAddedInput) {
    super(input);
  }

  static of(input: MentionsAddedInput): MentionsAdded {
    return new MentionsAdded(input);
  }
}
