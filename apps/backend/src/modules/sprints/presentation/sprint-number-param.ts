import { SprintNotFoundError } from '../domain/sprints.errors.js';

// At most 9 digits, so the number always fits the int4 column.
const SPRINT_NUMBER_PATTERN = /^[1-9]\d{0,8}$/;

/**
 * Reads the sprint number of an address.
 * @throws SprintNotFoundError when the text is not a positive whole number: such a sprint cannot exist
 */
export function parseSprintNumberParam(param: string): number {
  if (!SPRINT_NUMBER_PATTERN.test(param)) {
    throw new SprintNotFoundError(`Sprint not found: ${param}`);
  }
  return Number(param);
}
