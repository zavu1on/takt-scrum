import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';

export const RICH_TEXT_MAX_BYTES = 65_536;
/** Max levels of nested `content` arrays under the doc node. Nested lists use two levels each. */
export const RICH_TEXT_MAX_DEPTH = 32;

// The package has no DOM or Node typings, so links are checked by prefix instead of `URL`.
const ALLOWED_HREF = /^(?:https?:\/\/|mailto:)\S+$/i;

const optionalNullableString = storableTextSchema.nullable().optional();

// The editor writes exactly these values. Tiptap renders stored attrs over its own config,
// so any other value would let a member add reverse tabnabbing or overlay styles.
const LINK_REL = 'noopener noreferrer nofollow';

const linkMarkSchema = z.strictObject({
  type: z.literal('link'),
  attrs: z.strictObject({
    href: storableTextSchema.regex(ALLOWED_HREF, {
      message: 'Only http, https and mailto links are allowed',
    }),
    target: z.literal('_blank').nullable().optional(),
    rel: z.literal(LINK_REL).nullable().optional(),
    class: z.null().optional(),
  }),
});

const simpleMarkSchemas = (['bold', 'italic', 'underline', 'strike', 'code'] as const).map((type) =>
  z.strictObject({ type: z.literal(type) }),
);

const markSchema = z.union([...simpleMarkSchemas, linkMarkSchema]);

const textNodeSchema = z.strictObject({
  type: z.literal('text'),
  text: storableTextSchema.min(1),
  marks: z.array(markSchema).optional(),
});

const hardBreakNodeSchema = z.strictObject({ type: z.literal('hardBreak') });

export const mentionNodeSchema = z.strictObject({
  type: z.literal('mention'),
  attrs: z.strictObject({
    id: z.uuid(),
    label: storableTextSchema.min(1).max(100),
    mentionSuggestionChar: z.literal('@').nullable().optional(),
  }),
});

/**
 * Builds the structure of a document for the given inline nodes. Block nodes
 * are the same for every document kind, only the inline whitelist differs.
 */
const buildStructureSchema = <const Inline extends z.ZodType>(inlineNodeSchema: Inline) => {
  const paragraphNodeSchema = z.strictObject({
    type: z.literal('paragraph'),
    content: z.array(inlineNodeSchema).optional(),
  });

  const headingNodeSchema = z.strictObject({
    type: z.literal('heading'),
    attrs: z.strictObject({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
    content: z.array(inlineNodeSchema).optional(),
  });

  const codeBlockNodeSchema = z.strictObject({
    type: z.literal('codeBlock'),
    attrs: z.strictObject({ language: optionalNullableString }).optional(),
    content: z
      .array(z.strictObject({ type: z.literal('text'), text: storableTextSchema.min(1) }))
      .optional(),
  });

  const horizontalRuleNodeSchema = z.strictObject({ type: z.literal('horizontalRule') });

  const listItemNodeSchema = z.strictObject({
    type: z.literal('listItem'),
    get content() {
      return z.array(blockNodeSchema).optional();
    },
  });

  const taskItemNodeSchema = z.strictObject({
    type: z.literal('taskItem'),
    attrs: z.strictObject({ checked: z.boolean() }).optional(),
    get content() {
      return z.array(blockNodeSchema).optional();
    },
  });

  const bulletListNodeSchema = z.strictObject({
    type: z.literal('bulletList'),
    content: z.array(listItemNodeSchema).optional(),
  });

  const orderedListNodeSchema = z.strictObject({
    type: z.literal('orderedList'),
    attrs: z
      .strictObject({
        start: z.int().min(1).optional(),
        type: optionalNullableString,
      })
      .optional(),
    content: z.array(listItemNodeSchema).optional(),
  });

  const taskListNodeSchema = z.strictObject({
    type: z.literal('taskList'),
    content: z.array(taskItemNodeSchema).optional(),
  });

  const blockquoteNodeSchema = z.strictObject({
    type: z.literal('blockquote'),
    get content() {
      return z.array(blockNodeSchema).optional();
    },
  });

  const blockNodeSchema: z.ZodType<unknown> = z.union([
    paragraphNodeSchema,
    headingNodeSchema,
    bulletListNodeSchema,
    orderedListNodeSchema,
    taskListNodeSchema,
    blockquoteNodeSchema,
    codeBlockNodeSchema,
    horizontalRuleNodeSchema,
  ]);

  return z.strictObject({
    type: z.literal('doc'),
    content: z.array(blockNodeSchema).optional(),
  });
};

const utf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
};

/**
 * Checks nesting depth without recursion, so a hostile document cannot overflow
 * the stack before the recursive schema runs.
 */
const exceedsDepth = (root: unknown): boolean => {
  const stack: Array<{ node: unknown; depth: number }> = [{ node: root, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    const content = (node as { content?: unknown } | null)?.content;
    if (typeof node !== 'object' || node === null || !Array.isArray(content)) continue;
    if (depth + 1 > RICH_TEXT_MAX_DEPTH) return true;
    for (const child of content) stack.push({ node: child, depth: depth + 1 });
  }
  return false;
};

const structureSchema = buildStructureSchema(z.union([textNodeSchema, hardBreakNodeSchema]));
const commentStructureSchema = buildStructureSchema(
  z.union([textNodeSchema, hardBreakNodeSchema, mentionNodeSchema]),
);

/** Runs the depth and size checks before the structure, so parsing never throws. */
const guardedDoc = <T extends z.ZodType>(structure: T) =>
  z
    .unknown()
    .superRefine((value, ctx) => {
      if (exceedsDepth(value)) {
        ctx.addIssue({
          code: 'custom',
          message: `Document must not be nested deeper than ${RICH_TEXT_MAX_DEPTH} levels`,
        });
        return;
      }
      if (utf8ByteLength(JSON.stringify(value) ?? '') > RICH_TEXT_MAX_BYTES) {
        ctx.addIssue({
          code: 'custom',
          message: `Document must not exceed ${RICH_TEXT_MAX_BYTES} bytes`,
        });
      }
    })
    .pipe(structure);

/**
 * ProseMirror JSON document produced by the Tiptap editor. Only whitelisted
 * nodes, marks and attributes pass, links are limited to http, https and
 * mailto, nesting is limited to RICH_TEXT_MAX_DEPTH levels, and the JSON must
 * fit in RICH_TEXT_MAX_BYTES of UTF-8. Depth and size are checked first, so
 * parsing never throws on a hostile document.
 */
export const richTextDocSchema = guardedDoc(structureSchema);
export type RichTextDoc = z.infer<typeof structureSchema>;

/** Walks the document without recursion and tells whether it has visible content. */
const hasTextOrMention = (root: unknown): boolean => {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as { type?: string; text?: string; content?: unknown } | null;
    if (typeof node !== 'object' || node === null) continue;
    if (node.type === 'mention') return true;
    if (node.type === 'text' && typeof node.text === 'string' && node.text.trim() !== '') {
      return true;
    }
    if (Array.isArray(node.content)) stack.push(...node.content);
  }
  return false;
};

/**
 * Comment body: the same document as the description plus the inline `mention`
 * node. It must hold non-whitespace text or a mention.
 */
export const commentDocSchema = guardedDoc(commentStructureSchema).refine(hasTextOrMention, {
  message: 'Comment must contain text or a mention',
});
export type CommentDoc = z.infer<typeof commentStructureSchema>;
