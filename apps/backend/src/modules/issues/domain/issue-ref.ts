import { IssueNotFoundError } from './issues.errors.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** `issues.number` is a PostgreSQL int4. */
const MAX_ISSUE_NUMBER = 2_147_483_647;

export enum IssueRefKind {
  ById = 'by-id',
  ByNumber = 'by-number',
}

/** Address of an issue inside a project: a UUID or a key like `TKT-1`. */
export abstract class IssueRef {
  abstract readonly kind: IssueRefKind;

  /** Picks the branch for the kind of the reference. */
  abstract match<T>(branches: { byId: (id: string) => T; byNumber: (number: number) => T }): T;

  /**
   * @param raw the segment from the URL
   * @param projectKey key of the project from the URL; the prefix is compared without case
   * @throws IssueNotFoundError when the string is neither a UUID nor a key of this project
   */
  static parse(raw: string, projectKey: string): IssueRef {
    if (UUID_PATTERN.test(raw)) return new IssueRefById(raw);
    const dash = raw.lastIndexOf('-');
    if (dash > 0 && raw.slice(0, dash).toUpperCase() === projectKey.toUpperCase()) {
      const digits = raw.slice(dash + 1);
      if (/^[0-9]+$/.test(digits)) {
        const number = Number(digits);
        if (number >= 1 && number <= MAX_ISSUE_NUMBER) return new IssueRefByNumber(number);
      }
    }
    throw new IssueNotFoundError('Issue not found');
  }
}

/** A reference by the UUID of the issue. */
export class IssueRefById extends IssueRef {
  readonly kind = IssueRefKind.ById;

  constructor(readonly id: string) {
    super();
  }

  match<T>(branches: { byId: (id: string) => T; byNumber: (number: number) => T }): T {
    return branches.byId(this.id);
  }
}

/** A reference by the number of the issue in its project. */
export class IssueRefByNumber extends IssueRef {
  readonly kind = IssueRefKind.ByNumber;

  constructor(readonly number: number) {
    super();
  }

  match<T>(branches: { byId: (id: string) => T; byNumber: (number: number) => T }): T {
    return branches.byNumber(this.number);
  }
}
