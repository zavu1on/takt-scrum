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

  /** Two descriptions are equal when their JSON is the same. */
  equals(other: IssueDescription): boolean {
    return JSON.stringify(this.doc) === JSON.stringify(other.doc);
  }
}
