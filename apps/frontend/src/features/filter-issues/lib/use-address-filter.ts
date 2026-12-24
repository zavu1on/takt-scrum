import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * A filter that lives in the page address. Changes replace the history entry.
 *
 * A change runs no route loaders, so the address changes at once. The loaders only check the
 * session, and a filter needs no data from them. If the address waited for the server, a reload or
 * an opened card would still get the old filter.
 *
 * @param read Reads the filter from the address. It must be a stable reference.
 * @param write Writes the filter into a copy of the params. It must be a stable reference.
 */
export function useAddressFilter<T>(
  read: (params: URLSearchParams) => T,
  write: (params: URLSearchParams, filter: T) => URLSearchParams,
): [T, (next: T) => void] {
  const { search } = useLocation();
  const navigate = useNavigate();
  const filter = useMemo(() => read(new URLSearchParams(search)), [read, search]);
  const setFilter = useCallback(
    (next: T) => {
      const params = write(new URLSearchParams(search), next);
      // `defaultShouldRevalidate: false` skips the loaders. `flushSync` renders the new address
      // before the next input event can arrive.
      void navigate(
        { search: params.toString() },
        { replace: true, flushSync: true, defaultShouldRevalidate: false },
      );
    },
    [navigate, search, write],
  );
  return [filter, setFilter];
}
