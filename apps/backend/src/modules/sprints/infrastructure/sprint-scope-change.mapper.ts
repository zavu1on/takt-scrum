import type { SprintScopeChange as SprintScopeChangeRow } from '../../../generated/prisma/client.js';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChange,
  SprintScopeChangeKinds,
} from '../domain/sprint-scope-change.js';

/** Restores an entry of the scope log as the class of its kind. */
export const sprintScopeChangeMapper = {
  toDomain(row: SprintScopeChangeRow): SprintScopeChange {
    const base = {
      id: row.id,
      organizationId: row.organizationId,
      sprintId: row.sprintId,
      issueId: row.issueId,
      actorId: row.actorId,
      occurredAt: row.occurredAt,
    };
    // The Prisma enum and the domain enum hold the same literal values.
    switch (row.kind as SprintScopeChangeKinds) {
      case SprintScopeChangeKinds.Added:
        return IssueAddedToSprint.of(base, row.pointsAfter);
      case SprintScopeChangeKinds.Removed:
        return IssueRemovedFromSprint.of(base, row.pointsBefore);
      case SprintScopeChangeKinds.EstimateChanged:
        return IssueEstimateChangedInSprint.of(base, row.pointsBefore, row.pointsAfter);
    }
  },
};
