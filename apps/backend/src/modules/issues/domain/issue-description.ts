import { InvalidIssueDescriptionError } from './issues.errors.js';

// Same number as RICH_TEXT_MAX_BYTES in @takt/contracts: the domain must not import contracts.
const DESCRIPTION_MAX_BYTES = 65_536;

/**
 * Description of an issue: a rich text document kept as opaque JSON.
 * The node whitelist is checked by the contract schema at the HTTP border.
 */
export class IssueDescription {
  private constructor(readonly doc: unknown) {}

  /** @throws InvalidIssueDescriptionError when the JSON is larger than 65 536 bytes in UTF-8 */
  static of(doc: unknown): IssueDescription {
    const json = JSON.stringify(doc);
    if (json === undefined || Buffer.byteLength(json, 'utf8') > DESCRIPTION_MAX_BYTES) {
      throw new InvalidIssueDescriptionError('Issue description must be at most 64 KB in JSON');
    }
    return new IssueDescription(doc);
  }

  /** Wraps a stored document without checks. */
  static restore(doc: unknown): IssueDescription {
    return new IssueDescription(doc);
  }

  /**
   * Two descriptions are equal when their documents have the same content.
   * Key order does not count, because jsonb does not keep it. Array order does count.
   */
  equals(other: IssueDescription): boolean {
    return sameJson(this.doc, other.doc);
  }
}

function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => sameJson(item, b[index]))
    );
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]))
  );
}
