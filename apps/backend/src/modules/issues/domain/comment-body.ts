import { CommentBodyEmptyError, CommentBodyTooLargeError } from './issues.errors.js';

// Same number as RICH_TEXT_MAX_BYTES in @takt/contracts: the domain must not import contracts.
const COMMENT_MAX_BYTES = 65_536;

interface DocNode {
  type?: unknown;
  text?: unknown;
  attrs?: { id?: unknown };
  content?: unknown;
}

/**
 * Body of a comment: a rich text document kept as opaque JSON.
 * The node whitelist is checked by the contract schema at the HTTP border.
 */
export class CommentBody {
  private constructor(readonly doc: unknown) {}

  /**
   * @throws CommentBodyTooLargeError when the JSON is larger than 65 536 bytes in UTF-8
   * @throws CommentBodyEmptyError when the document has no non-blank text and no mention
   */
  static of(doc: unknown): CommentBody {
    const json = JSON.stringify(doc);
    if (json === undefined || Buffer.byteLength(json, 'utf8') > COMMENT_MAX_BYTES) {
      throw new CommentBodyTooLargeError('Comment must be at most 64 KB in JSON');
    }
    const body = new CommentBody(doc);
    if (!body.hasContent()) throw new CommentBodyEmptyError('Comment must not be empty');
    return body;
  }

  /** Wraps a stored document without checks. */
  static restore(doc: unknown): CommentBody {
    return new CommentBody(doc);
  }

  /** @returns ids of the `mention` nodes in order of appearance, without repeats */
  mentionedUserIds(): string[] {
    const ids = new Set<string>();
    this.walk((node) => {
      if (node.type === 'mention' && typeof node.attrs?.id === 'string') ids.add(node.attrs.id);
    });
    return [...ids];
  }

  private hasContent(): boolean {
    let found = false;
    this.walk((node) => {
      if (node.type === 'mention') found = true;
      if (typeof node.text === 'string' && node.text.trim() !== '') found = true;
    });
    return found;
  }

  private walk(visit: (node: DocNode) => void): void {
    const visitNode = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return;
      visit(node as DocNode);
      const { content } = node as DocNode;
      if (Array.isArray(content)) content.forEach(visitNode);
    };
    visitNode(this.doc);
  }
}
