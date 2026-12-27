import type { CalendarDate } from '../../../shared/domain/calendar-date.js';

/** What a notification is about. */
export enum NotificationTypes {
  CommentMention = 'comment_mention',
  IssueCommented = 'issue_commented',
  IssueAssigned = 'issue_assigned',
  IssueStatusChanged = 'issue_status_changed',
  SprintArrhythmia = 'sprint_arrhythmia',
}

/** The kind of entity a notification points to. */
export type NotificationEntityType = 'issue' | 'sprint';

export interface NotificationState {
  id: string;
  organizationId: string;
  projectId: string;
  /** The user who receives the notification. */
  userId: string;
  entityId: string;
  readAt: Date | null;
  createdAt: Date;
}

/** The state of a notification about an issue. */
export interface IssueNotificationState extends NotificationState {
  /** The user whose action it tells about. */
  actorId: string;
}

/** A new notification about an issue: unread, and created at the time of the action. */
export type NewNotification = Omit<IssueNotificationState, 'readAt'>;

/** A message to one user. */
export abstract class Notification {
  abstract readonly type: NotificationTypes;
  abstract readonly entityType: NotificationEntityType;
  private readonly state: NotificationState;

  protected constructor(input: Omit<NotificationState, 'readAt'> | NotificationState) {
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
  /** The user whose action it tells about, or null when it tells about no action. */
  abstract get actorId(): string | null;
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
  /** The day for which a user gets such a notification at most once, or null without a limit. */
  get day(): CalendarDate | null {
    return null;
  }

  /** Data of the kind that is not an id of another entity. */
  get payload(): Record<string, string | number> {
    return {};
  }
}

/** A message to one user about one action of another user on an issue. */
export abstract class IssueNotification extends Notification {
  readonly entityType = 'issue';
  private readonly author: string;

  protected constructor(input: NewNotification | IssueNotificationState) {
    const { actorId, ...state } = input;
    super(state);
    this.author = actorId;
  }

  get actorId(): string {
    return this.author;
  }
}

/** "You are now the assignee of the issue". */
export class IssueAssignedNotification extends IssueNotification {
  readonly type = NotificationTypes.IssueAssigned;

  static create(input: NewNotification): IssueAssignedNotification {
    return new IssueAssignedNotification(input);
  }

  static restore(state: IssueNotificationState): IssueAssignedNotification {
    return new IssueAssignedNotification(state);
  }
}

/** "The status of your issue changed". */
export class IssueStatusChangedNotification extends IssueNotification {
  readonly type = NotificationTypes.IssueStatusChanged;
  private readonly statusChange: { from: string; to: string };

  private constructor(
    input: NewNotification | IssueNotificationState,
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
    state: IssueNotificationState,
    statusChange: { from: string; to: string },
  ): IssueStatusChangedNotification {
    return new IssueStatusChangedNotification(state, statusChange);
  }

  override get payload(): Record<string, string> {
    return { ...this.statusChange };
  }
}

/** A notification about a comment. It goes away with the comment. */
export abstract class CommentNotification extends IssueNotification {
  private readonly aboutCommentId: string;

  protected constructor(input: NewNotification | IssueNotificationState, commentId: string) {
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

  static restore(state: IssueNotificationState, commentId: string): CommentMentionNotification {
    return new CommentMentionNotification(state, commentId);
  }
}

/** "Your issue has a new comment". */
export class IssueCommentedNotification extends CommentNotification {
  readonly type = NotificationTypes.IssueCommented;

  static create(input: NewNotification, commentId: string): IssueCommentedNotification {
    return new IssueCommentedNotification(input, commentId);
  }

  static restore(state: IssueNotificationState, commentId: string): IssueCommentedNotification {
    return new IssueCommentedNotification(state, commentId);
  }
}

/** The data of a notification about the arrhythmia of a sprint. */
export interface ArrhythmiaDetails {
  /** The day of the organization for which the Pulse was measured. */
  day: CalendarDate;
  /** The score at the moment when the sprint moved into the zone. */
  score: number;
}

/** "The Pulse of the sprint is in the arrhythmia zone". It has no author. */
export class SprintArrhythmiaNotification extends Notification {
  readonly type = NotificationTypes.SprintArrhythmia;
  readonly entityType = 'sprint';
  readonly score: number;
  private readonly measuredDay: CalendarDate;

  private constructor(
    input: Omit<NotificationState, 'readAt'> | NotificationState,
    details: ArrhythmiaDetails,
  ) {
    super(input);
    this.measuredDay = details.day;
    this.score = details.score;
  }

  static create(
    input: Omit<NotificationState, 'readAt'>,
    details: ArrhythmiaDetails,
  ): SprintArrhythmiaNotification {
    return new SprintArrhythmiaNotification(input, details);
  }

  static restore(
    state: NotificationState,
    details: ArrhythmiaDetails,
  ): SprintArrhythmiaNotification {
    return new SprintArrhythmiaNotification(state, details);
  }

  get actorId(): null {
    return null;
  }

  override get day(): CalendarDate {
    return this.measuredDay;
  }

  override get payload(): Record<string, number> {
    return { score: this.score };
  }
}
