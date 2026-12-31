import { useEffect } from 'react';

const APP_NAME = 'Takt';

/** Writes the parts and the app name to the title of the document: «Backlog · TKT · Takt». */
export function useDocumentTitle(parts: (string | undefined)[]) {
  // A name that is not loaded yet makes the title «Takt», not a title with a hole.
  const title = parts.every(Boolean) ? [...parts, APP_NAME].join(' · ') : APP_NAME;

  useEffect(() => {
    document.title = title;
  }, [title]);
}
