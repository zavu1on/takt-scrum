import type { MouseEvent } from 'react';

/** A modified click opens a link in a new tab or window, so the user stays in the center. */
export const isModifiedClick = (event: MouseEvent) =>
  event.metaKey || event.ctrlKey || event.shiftKey;
