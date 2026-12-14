import { IssueNotFoundError } from './issues.errors.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type IssueRefValue = { id: string } | { number: number };

/** Address of an issue inside a project: a UUID or a key like `TKT-1`. */
export const IssueRef = {
  /**
   * @param raw the segment from the URL
   * @param projectKey key of the project from the URL; the prefix is compared without case
   * @throws IssueNotFoundError when the string is neither a UUID nor a key of this project
   */
  parse(raw: string, projectKey: string): IssueRefValue {
    if (UUID_PATTERN.test(raw)) return { id: raw };
    const dash = raw.lastIndexOf('-');
    if (dash > 0 && raw.slice(0, dash).toUpperCase() === projectKey.toUpperCase()) {
      const digits = raw.slice(dash + 1);
      if (/^[0-9]+$/.test(digits)) {
        const number = Number(digits);
        if (Number.isSafeInteger(number) && number >= 1) return { number };
      }
    }
    throw new IssueNotFoundError('Issue not found');
  },
};
