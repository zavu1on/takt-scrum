import type { BoardStatus } from '@takt/contracts';
import { createContext, use, type RefObject } from 'react';

export interface BoardMoveState {
  /** Tells whether the user has the `move_issues` permission. */
  canMove: boolean;
  /** Sends the move of an issue to the column with the given status. */
  move: (issueKey: string, status: BoardStatus) => void;
  /** Puts a text in the live region, so a screen reader says it. */
  announce: (text: string) => void;
  /**
   * The key of the card that had the focus when it left its column. It takes the focus when it
   * appears in the other one.
   */
  focusRequest: RefObject<string | null>;
}

export const BoardMoveContext = createContext<BoardMoveState | null>(null);

/** Reads the state of the board provider. Cards and columns stand inside `BoardDndProvider`. */
export function useBoardMove(): BoardMoveState {
  const state = use(BoardMoveContext);
  if (!state) throw new Error('BoardDndProvider is missing');
  return state;
}
