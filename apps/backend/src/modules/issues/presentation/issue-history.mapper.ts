import { type IssueHistoryResponse, issueHistoryResponseSchema } from '@takt/contracts';
import type { IssueHistoryCard } from '../application/use-cases/get-issue-history.use-case.js';
import { IssueFields } from '../domain/issue-change.js';
import {
  IssueEventContentChange,
  IssueEventEpicChange,
  IssueEventLabelsChange,
  IssueEventValueChange,
  IssueUpdatedEvent,
  type IssueEventChange,
} from '../domain/issue-event.js';

/** Builds the answer of the history route. The contract schema checks the result. */
export function toIssueHistoryResponse(cards: readonly IssueHistoryCard[]): IssueHistoryResponse {
  return issueHistoryResponseSchema.parse(
    cards.map((card) => {
      const base = {
        id: card.event.id,
        createdAt: card.event.occurredAt.toISOString(),
        actor: card.actor,
      };
      if (!(card.event instanceof IssueUpdatedEvent)) return { ...base, kind: 'created' };
      return { ...base, kind: 'updated', change: toChange(card.event.change, card) };
    }),
  );
}

function toChange(change: IssueEventChange, card: IssueHistoryCard): unknown {
  if (change instanceof IssueEventValueChange) {
    if (change.field === IssueFields.Assignee) {
      return {
        field: change.field,
        from: toAssignee(change.from, card),
        to: toAssignee(change.to, card),
      };
    }
    return { field: change.field, from: change.from, to: change.to };
  }
  if (change instanceof IssueEventEpicChange) {
    return { field: change.field, from: change.from, to: change.to };
  }
  if (change instanceof IssueEventLabelsChange) {
    return { field: change.field, added: change.added, removed: change.removed };
  }
  if (change instanceof IssueEventContentChange) return { field: change.field };
  throw new Error('Unknown change of an issue event');
}

/** A user without a record in the directory keeps the id and loses the name. */
function toAssignee(id: string | number | null, card: IssueHistoryCard) {
  if (typeof id !== 'string') return null;
  const user = card.assignees.get(id);
  return { userId: id, name: user?.name ?? null, avatarUrl: user?.avatarUrl ?? null };
}
