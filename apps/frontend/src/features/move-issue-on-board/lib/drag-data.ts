import type { BoardIssue } from '@takt/contracts';

/** What the drop handler and the announcements read from the dragged card. */
export interface DragCardData {
  issue: BoardIssue;
}
