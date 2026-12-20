import { IssueTypes } from './issue-enums.js';

/** What the Definition of Ready needs to know about an issue. */
export interface ReadinessFacts {
  type: IssueTypes;
  storyPoints: number | null;
  hasDescription: boolean;
  acceptanceCriteriaCount: number;
}

/**
 * BKL-06: an issue is ready for a sprint when it has an estimate, a description and at least one
 * acceptance criterion. Epics are never ready. Whether a criterion is checked does not matter.
 */
export function isReadyForSprint(facts: ReadinessFacts): boolean {
  if (facts.type === IssueTypes.Epic) return false;
  return facts.storyPoints !== null && facts.hasDescription && facts.acceptanceCriteriaCount > 0;
}
