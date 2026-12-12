import { z } from 'zod';
import { InvitationNotFoundError } from '../domain/organizations.errors.js';

/** An id that is not a UUID cannot name an invitation, so it gets the same 404 as an unknown one. */
export function invitationIdOf(value: string): string {
  if (!z.uuid().safeParse(value).success) {
    throw new InvitationNotFoundError('Invitation not found');
  }
  return value;
}
