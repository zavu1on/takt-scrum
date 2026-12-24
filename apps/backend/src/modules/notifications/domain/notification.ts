/** What a notification is about. */
export enum NotificationTypes {
  CommentMention = 'comment_mention',
  IssueCommented = 'issue_commented',
  IssueAssigned = 'issue_assigned',
  IssueStatusChanged = 'issue_status_changed',
}

/** The kind of entity a notification points to. Other kinds come later. */
export type NotificationEntityType = 'issue';

export interface NotificationState {
  id: string;
  organizationId: string;
  projectId: string;
  /** The user who receives the notification. */
  userId: string;
  /** The user whose action it tells about. */
  actorId: string;
  entityId: string;
  readAt: Date | null;
  createdAt: Date;
}

/** A new notification: unread, and created at the time of the action. */
export type NewNotification = Omit<NotificationState, 'readAt'>;

/** A message to one user about one action of another user. */
export abstract class Notification {
  abstract readonly type: NotificationTypes;
  readonly entityType: NotificationEntityType = 'issue';
  private readonly state: NotificationState;

  protected constructor(input: NewNotification | NotificationState) {
    // A new notification has no time of reading yet.
    this.state = { readAt: null, ...input };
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
  get userId(): string {
    return this.state.userId;
  }
  get actorId(): string {
    return this.state.actorId;
  }
  get entityId(): string {
    return this.state.entityId;
  }
  get readAt(): Date | null {
    return this.state.readAt;
  }
  get createdAt(): Date {
    return this.state.createdAt;
  }
  /** Keeps the time of the first reading. */
  markRead(now: Date): void {
    this.state.readAt ??= now;
  }
  /** The comment the notification is about, so that it can go away with the comment. */
  get commentId(): string | null {
    return null;
  }
  /** Data of the kind that is not an id of another entity. */
  get payload(): Record<string, string> {
    return {};
  }
}

/** "You are now the assignee of the issue". */
export class IssueAssignedNotification extends Notification {
  readonly type = NotificationTypes.IssueAssigned;

  static create(input: NewNotification): IssueAssignedNotification {
    return new IssueAssignedNotification(input);
  }

  static restore(state: NotificationState): IssueAssignedNotification {
    return new IssueAssignedNotification(state);
  }
}

/** "The status of your issue changed". */
export class IssueStatusChangedNotification extends Notification {
  readonly type = NotificationTypes.IssueStatusChanged;
  private readonly statusChange: { from: string; to: string };

  private constructor(
    input: NewNotification | NotificationState,
    statusChange: { from: string; to: string },
  ) {
    super(input);
    this.statusChange = { from: statusChange.from, to: statusChange.to };
  }

  static create(
    input: NewNotification,
    statusChange: { from: string; to: string },
  ): IssueStatusChangedNotification {
    return new IssueStatusChangedNotification(input, statusChange);
  }

  static restore(
    state: NotificationState,
    statusChange: { from: string; to: string },
  ): IssueStatusChangedNotification {
    return new IssueStatusChangedNotification(state, statusChange);
  }

  override get payload(): Record<string, string> {
    return { ...this.statusChange };
  }
}

/** A notification about a comment. It goes away with the comment. */
export abstract class CommentNotification extends Notification {
  private readonly aboutCommentId: string;

  protected constructor(input: NewNotification | NotificationState, commentId: string) {
    super(input);
    this.aboutCommentId = commentId;
  }

  override get commentId(): string {
    return this.aboutCommentId;
  }
}

/** "You are mentioned in a comment". */
export class CommentMentionNotification extends CommentNotification {
  readonly type = NotificationTypes.CommentMention;

  static create(input: NewNotification, commentId: string): CommentMentionNotification {
    return new CommentMentionNotification(input, commentId);
  }

  static restore(state: NotificationState, commentId: string): CommentMentionNotification {
    return new CommentMentionNotification(state, commentId);
  }
}

/** "Your issue has a new comment". */
export class IssueCommentedNotification extends CommentNotification {
  readonly type = NotificationTypes.IssueCommented;

  static create(input: NewNotification, commentId: string): IssueCommentedNotification {
    return new IssueCommentedNotification(input, commentId);
  }

  static restore(state: NotificationState, commentId: string): IssueCommentedNotification {
    return new IssueCommentedNotification(state, commentId);
  }
}
