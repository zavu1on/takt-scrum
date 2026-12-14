import { z } from 'zod';

export const RICH_TEXT_MAX_BYTES = 65_536;
/** Max levels of nested `content` arrays under the doc node. Nested lists use two levels each. */
export const RICH_TEXT_MAX_DEPTH = 32;

// The package has no DOM or Node typings, so links are checked by prefix instead of `URL`.
const ALLOWED_HREF = /^(?:https?:\/\/|mailto:)\S+$/i;

const optionalNullableString = z.string().nullable().optional();

// The editor writes exactly these values. Tiptap renders stored attrs over its own config,
// so any other value would let a member add reverse tabnabbing or overlay styles.
const LINK_REL = 'noopener noreferrer nofollow';

const linkMarkSchema = z.strictObject({
  type: z.literal('link'),
  attrs: z.strictObject({
    href: z
      .string()
      .regex(ALLOWED_HREF, { message: 'Only http, https and mailto links are allowed' }),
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
  text: z.string().min(1),
  marks: z.array(markSchema).optional(),
});

const hardBreakNodeSchema = z.strictObject({ type: z.literal('hardBreak') });

const inlineNodeSchema = z.union([textNodeSchema, hardBreakNodeSchema]);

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
  attrs: z.strictObject({ language: z.string().nullable().optional() }).optional(),
  content: z.array(z.strictObject({ type: z.literal('text'), text: z.string().min(1) })).optional(),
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

const blockNodeSchema = z.union([
  paragraphNodeSchema,
  headingNodeSchema,
  bulletListNodeSchema,
  orderedListNodeSchema,
  taskListNodeSchema,
  blockquoteNodeSchema,
  codeBlockNodeSchema,
  horizontalRuleNodeSchema,
]);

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

const structureSchema = z.strictObject({
  type: z.literal('doc'),
  content: z.array(blockNodeSchema).optional(),
});

/**
 * ProseMirror JSON document produced by the Tiptap editor. Only whitelisted
 * nodes, marks and attributes pass, links are limited to http, https and
 * mailto, nesting is limited to RICH_TEXT_MAX_DEPTH levels, and the JSON must
 * fit in RICH_TEXT_MAX_BYTES of UTF-8. Depth and size are checked first, so
 * parsing never throws on a hostile document.
 */
export const richTextDocSchema = z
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
  .pipe(structureSchema);
export type RichTextDoc = z.infer<typeof structureSchema>;
