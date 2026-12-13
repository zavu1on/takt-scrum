import type { CookieOptions } from 'express';
import type { Auth } from './create-auth.js';

/** The session cookie as Better Auth sets it, so another module can clear it without a copied name. */
export async function getSessionCookie(
  auth: Auth,
): Promise<{ name: string; attributes: CookieOptions }> {
  const { name, attributes } = (await auth.$context).authCookies.sessionToken;
  // Better Auth writes `sameSite` as `Lax`, and Express wants it in lower case.
  return {
    name,
    attributes: {
      ...attributes,
      sameSite: attributes.sameSite?.toLowerCase() as CookieOptions['sameSite'],
    },
  };
}
