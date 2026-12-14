const SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d)/i;
const ALLOWED = /^(?:https?:\/\/|mailto:)\S+$/i;

/**
 * Turns the text typed into the link field into an address the editor may store.
 * An address without a scheme gets `https://`.
 * @returns The address, or `null` when it is empty or its scheme is not `http`, `https` or `mailto`.
 */
export function normalizeHref(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const href = SCHEME.test(text) ? text : `https://${text}`;
  return ALLOWED.test(href) ? href : null;
}

/** Tells whether the editor may keep a link to this address. Used by the Link extension. */
export function isAllowedHref(href: string): boolean {
  return ALLOWED.test(href.trim());
}
