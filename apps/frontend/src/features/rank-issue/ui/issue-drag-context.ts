import type { BacklogIssue } from '@takt/contracts';
import { createContext, use } from 'react';

/** The drag state that the lists of sections read, and the action that moves an issue. */
export interface IssueDragState {
  /** The id of the lifted issue, or null when nothing is lifted. */
  activeId: string | null;
  /** Whether the lifted issue is an epic, which no sprint section accepts. */
  activeIsEpic: boolean;
  /** The section the lifted issue came from. */
  activeSectionId: string | null;
  /** The section under the lifted issue. */
  overSectionId: string | null;
  /** Moves an issue to a section after the anchor, like the drop does. */
  /** The rows of a section as the cache holds them now, newer than the last render after a quick press. */
  sectionIssues: (sprintId: string | null) => BacklogIssue[] | undefined;
  /**
   * Registers an element that belongs to a sprint section and refuses a dragged epic. Several
   * elements may belong to one section.
   * @returns A function that removes only this element.
   */
  registerSprintZone: (node: HTMLElement) => () => void;
  /**
   * Registers an element that takes no dragged row, like the section of an active sprint. A row
   * lifted over it has no drop target. Several elements may belong to one zone.
   * @returns A function that removes only this element.
   */
  registerClosedZone: (node: HTMLElement) => () => void;
  move: (move: { issueId: string; sprintId: string | null; afterIssueId: string | null }) => void;
}

export const IssueDragContext = createContext<IssueDragState | null>(null);

/** Reads the drag state. The lists of sections must stand inside `IssueDragProvider`. */
export function useIssueDrag() {
  const state = use(IssueDragContext);
  if (!state) throw new Error('useIssueDrag must be used inside IssueDragProvider');
  return state;
}
