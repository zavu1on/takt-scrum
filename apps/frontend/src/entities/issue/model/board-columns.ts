import { BOARD_STATUSES, type BoardStatus, type IssueStatus } from '@takt/contracts';

/** The columns of the board, left to right. */
export const BOARD_COLUMNS = BOARD_STATUSES;

/** The column of an issue. An issue in `backlog` stands in To Do. */
export function boardColumnOf(status: IssueStatus): BoardStatus {
  return status === 'backlog' ? 'todo' : (status as BoardStatus);
}

/** The column next to the given one, or `null` beyond the edge of the board. */
export function neighbourColumn(
  column: BoardStatus,
  direction: 'left' | 'right',
): BoardStatus | null {
  const index = BOARD_COLUMNS.indexOf(column) + (direction === 'left' ? -1 : 1);
  return BOARD_COLUMNS[index] ?? null;
}
