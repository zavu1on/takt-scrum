import { z } from 'zod';
import { ProjectMemberNotFoundError } from '../domain/projects.errors.js';

/**
 * Reads the membership id of an address.
 * @throws ProjectMemberNotFoundError when the text is not a UUID: such a member cannot exist
 */
export function parseMembershipIdParam(param: string): string {
  if (!z.uuid().safeParse(param).success) {
    throw new ProjectMemberNotFoundError(`Not a project member: ${param}`);
  }
  return param;
}
