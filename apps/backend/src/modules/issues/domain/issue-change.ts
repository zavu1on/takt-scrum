export enum IssueFields {
  Title = 'title',
  Description = 'description',
  AcceptanceCriteria = 'acceptanceCriteria',
  Type = 'type',
  Status = 'status',
  Priority = 'priority',
  StoryPoints = 'storyPoints',
  Assignee = 'assignee',
  Epic = 'epic',
  Labels = 'labels',
}

export type IssueValueField =
  | IssueFields.Title
  | IssueFields.Type
  | IssueFields.Status
  | IssueFields.Priority
  | IssueFields.StoryPoints
  | IssueFields.Assignee
  | IssueFields.Epic;

export type IssueContentField = IssueFields.Description | IssueFields.AcceptanceCriteria;

/** One field of an issue that got a new value. */
export abstract class IssueChange {
  abstract readonly field: IssueFields;
}

/** A field with a plain value. `from` and `to` are null when the field is empty. For assignee and epic they are ids. */
export class IssueValueChange extends IssueChange {
  constructor(
    readonly field: IssueValueField,
    readonly from: string | number | null,
    readonly to: string | number | null,
  ) {
    super();
  }
}

/** The labels of an issue: ids that were added and ids that were removed. */
export class IssueLabelsChange extends IssueChange {
  readonly field = IssueFields.Labels;

  constructor(
    readonly added: readonly string[],
    readonly removed: readonly string[],
  ) {
    super();
  }
}

/** Description or criteria: only the fact of the change is kept, not the values. */
export class IssueContentChange extends IssueChange {
  constructor(readonly field: IssueContentField) {
    super();
  }
}
