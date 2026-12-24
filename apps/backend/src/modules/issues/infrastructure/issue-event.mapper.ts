import type { Prisma } from '../../../generated/prisma/client.js';
import {
  IssueFields,
  type IssueContentField,
  type IssueValueField,
} from '../domain/issue-change.js';
import {
  IssueAddedToSprintEvent,
  IssueBlockedEvent,
  IssueCreatedEvent,
  IssueDeletedEvent,
  IssueEventContentChange,
  IssueEventEpicChange,
  IssueEventLabelsChange,
  IssueEventTypes,
  IssueEventValueChange,
  IssueRemovedFromSprintEvent,
  IssueUnblockedEvent,
  IssueUpdatedEvent,
  type BlockingIssueSnapshot,
  type EpicSnapshot,
  type IssueEvent,
  type IssueEventBase,
  type IssueEventChange,
  type LabelSnapshot,
  type SprintSnapshot,
} from '../domain/issue-event.js';

/** A row of `activity_events` that belongs to an issue. */
export interface IssueEventRow {
  id: string;
  organizationId: string;
  projectId: string | null;
  issueId: string | null;
  actorId: string;
  type: string;
  payload: unknown;
  createdAt: Date;
}

const VALUE_FIELDS: readonly string[] = [
  IssueFields.Title,
  IssueFields.Type,
  IssueFields.Status,
  IssueFields.Priority,
  IssueFields.StoryPoints,
  IssueFields.Assignee,
];
const CONTENT_FIELDS: readonly string[] = [IssueFields.Description, IssueFields.AcceptanceCriteria];

function fail(message: string): never {
  throw new Error(`Invalid activity event: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseScalar(value: unknown): string | number | null {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  return fail('a value is not a string, a number or null');
}

function parseEpic(value: unknown): EpicSnapshot | null {
  if (value === null) return null;
  if (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.key === 'string' &&
    typeof value.title === 'string'
  ) {
    return { id: value.id, key: value.key, title: value.title };
  }
  return fail('an epic snapshot is malformed');
}

function parseBlockingIssue(value: unknown): BlockingIssueSnapshot | null {
  if (value === null) return null;
  if (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.key === 'string' &&
    typeof value.title === 'string'
  ) {
    return { id: value.id, key: value.key, title: value.title };
  }
  return fail('a blocking issue snapshot is malformed');
}

function parseBlocked(base: IssueEventBase, payload: unknown): IssueBlockedEvent {
  if (!isRecord(payload) || typeof payload.reason !== 'string') {
    return fail('a block event has no reason');
  }
  return IssueBlockedEvent.of(base, payload.reason, parseBlockingIssue(payload.blockingIssue));
}

function parseSprint(payload: unknown): SprintSnapshot {
  if (
    isRecord(payload) &&
    isRecord(payload.sprint) &&
    typeof payload.sprint.id === 'string' &&
    typeof payload.sprint.name === 'string'
  ) {
    return { id: payload.sprint.id, name: payload.sprint.name };
  }
  return fail('a sprint event has no sprint snapshot');
}

function parseLabels(value: unknown): LabelSnapshot[] {
  if (!Array.isArray(value)) return fail('labels are not a list');
  return value.map((label: unknown) => {
    if (
      isRecord(label) &&
      typeof label.id === 'string' &&
      typeof label.name === 'string' &&
      typeof label.color === 'string'
    ) {
      return { id: label.id, name: label.name, color: label.color };
    }
    return fail('a label snapshot is malformed');
  });
}

function parseChange(payload: unknown): IssueEventChange {
  if (!isRecord(payload) || typeof payload.field !== 'string') return fail('payload has no field');
  const { field } = payload;
  if (VALUE_FIELDS.includes(field)) {
    return new IssueEventValueChange(
      field as IssueValueField,
      parseScalar(payload.from),
      parseScalar(payload.to),
    );
  }
  if (field === IssueFields.Epic) {
    return new IssueEventEpicChange(parseEpic(payload.from), parseEpic(payload.to));
  }
  if (field === IssueFields.Labels) {
    return new IssueEventLabelsChange(parseLabels(payload.added), parseLabels(payload.removed));
  }
  if (CONTENT_FIELDS.includes(field))
    return new IssueEventContentChange(field as IssueContentField);
  return fail(`unknown field ${field}`);
}

function payloadOf(change: IssueEventChange): Prisma.InputJsonObject {
  if (change instanceof IssueEventValueChange) {
    return { field: change.field, from: change.from, to: change.to };
  }
  if (change instanceof IssueEventEpicChange) {
    return {
      field: change.field,
      from: change.from === null ? null : { ...change.from },
      to: change.to === null ? null : { ...change.to },
    };
  }
  if (change instanceof IssueEventLabelsChange) {
    return {
      field: change.field,
      added: change.added.map((label) => ({ ...label })),
      removed: change.removed.map((label) => ({ ...label })),
    };
  }
  return { field: change.field };
}

function payloadOfEvent(event: IssueEvent): Prisma.InputJsonObject {
  if (event instanceof IssueUpdatedEvent) return payloadOf(event.change);
  if (event instanceof IssueBlockedEvent) {
    return {
      reason: event.reason,
      blockingIssue: event.blockingIssue === null ? null : { ...event.blockingIssue },
    };
  }
  if (event instanceof IssueAddedToSprintEvent || event instanceof IssueRemovedFromSprintEvent) {
    return { sprint: { ...event.sprint } };
  }
  return {};
}

/** Converts between `IssueEvent` and a row of `activity_events`. */
export const issueEventMapper = {
  toRow(event: IssueEvent): Prisma.ActivityEventUncheckedCreateInput {
    return {
      id: event.id,
      organizationId: event.organizationId,
      projectId: event.projectId,
      issueId: event.issueId,
      actorId: event.actorId,
      type: event.type,
      payload: payloadOfEvent(event),
      createdAt: event.occurredAt,
    };
  },

  /** @throws Error when the type or the payload is not known */
  toEvent(row: IssueEventRow): IssueEvent {
    if (row.projectId === null || row.issueId === null) fail('an issue event has no issue');
    const base: IssueEventBase = {
      id: row.id,
      organizationId: row.organizationId,
      projectId: row.projectId,
      issueId: row.issueId,
      actorId: row.actorId,
      occurredAt: row.createdAt,
    };
    if (row.type === IssueEventTypes.IssueCreated) return IssueCreatedEvent.of(base);
    if (row.type === IssueEventTypes.IssueUpdated) {
      return IssueUpdatedEvent.restore(base, parseChange(row.payload));
    }
    if (row.type === IssueEventTypes.IssueBlocked) return parseBlocked(base, row.payload);
    if (row.type === IssueEventTypes.IssueUnblocked) return IssueUnblockedEvent.of(base);
    if (row.type === IssueEventTypes.IssueDeleted) return IssueDeletedEvent.of(base);
    if (row.type === IssueEventTypes.IssueSprintAdded) {
      return IssueAddedToSprintEvent.of(base, parseSprint(row.payload));
    }
    if (row.type === IssueEventTypes.IssueSprintRemoved) {
      return IssueRemovedFromSprintEvent.of(base, parseSprint(row.payload));
    }
    return fail(`unknown type ${row.type}`);
  },
};
