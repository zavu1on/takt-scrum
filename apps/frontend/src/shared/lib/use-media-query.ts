import { useSyncExternalStore } from 'react';

/**
 * Follows a CSS media query.
 * @param query For example `(min-width: 1024px)`.
 * @returns `true` while the query matches.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
