import { useEffect, useState } from 'react';

/**
 * Returns the value after it stayed unchanged for `delayMs`.
 * @param value The fast-changing value, for example the text of an input.
 * @param delayMs The pause in milliseconds.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
