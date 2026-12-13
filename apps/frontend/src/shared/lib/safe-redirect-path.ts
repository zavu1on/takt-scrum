/**
 * Returns the value only if it is a safe in-app path.
 * A safe path starts with a single "/" and has no "//" or "\" at the start.
 * @param value Raw `redirectTo` query value.
 * @returns The same path, or `null` if it may lead to another site.
 */
export function safeRedirectPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  return value;
}
