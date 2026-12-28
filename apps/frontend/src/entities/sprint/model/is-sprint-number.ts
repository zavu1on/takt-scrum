// The same rule as the API has. Any other segment may match another route there, like `defaults`.
const SPRINT_NUMBER_PATTERN = /^[1-9]\d{0,8}$/;

/** Tells whether the segment of an address can be the number of a sprint. */
export const isSprintNumber = (segment: string) => SPRINT_NUMBER_PATTERN.test(segment);
