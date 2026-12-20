import { describe, expect, it } from 'vitest';
import { RICH_TEXT_MAX_DEPTH, commentDocSchema, richTextDocSchema } from './rich-text.js';

const text = (value: string, marks?: unknown[]) =>
  marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });

const fullDoc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [text('Context')] },
    paragraph(
      text('See '),
      text('the docs', [
        {
          type: 'link',
          attrs: {
            href: 'https://example.com',
            target: '_blank',
            rel: 'noopener noreferrer nofollow',
            class: null,
          },
        },
        { type: 'bold' },
      ]),
      { type: 'hardBreak' },
      text('code', [{ type: 'code' }]),
    ),
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one'))] }] },
    {
      type: 'orderedList',
      attrs: { start: 1, type: null },
      content: [{ type: 'listItem', content: [paragraph(text('first'))] }],
    },
    {
      type: 'taskList',
      content: [
        { type: 'taskItem', attrs: { checked: false }, content: [paragraph(text('Check logs'))] },
      ],
    },
    { type: 'blockquote', content: [paragraph(text('quote'))] },
    { type: 'codeBlock', attrs: { language: null }, content: [text('const a = 1;')] },
    { type: 'horizontalRule' },
  ],
};

describe('richTextDocSchema', () => {
  it('accepts a document with every supported node and mark', () => {
    expect(richTextDocSchema.safeParse(fullDoc).success).toBe(true);
  });
});

const docWith = (...content: unknown[]) => ({ type: 'doc', content });
const linkTo = (href: string) => docWith(paragraph(text('x', [{ type: 'link', attrs: { href } }])));

describe('richTextDocSchema rejections', () => {
  it('accepts mailto and http links', () => {
    expect(richTextDocSchema.safeParse(linkTo('mailto:a@b.co')).success).toBe(true);
    expect(richTextDocSchema.safeParse(linkTo('http://example.com')).success).toBe(true);
  });

  it('rejects a javascript link', () => {
    expect(richTextDocSchema.safeParse(linkTo('javascript:alert(1)')).success).toBe(false);
  });

  it('rejects a link with leading whitespace before the scheme', () => {
    expect(richTextDocSchema.safeParse(linkTo(' javascript:alert(1)')).success).toBe(false);
  });

  it('rejects a heading of level 4', () => {
    const doc = docWith({ type: 'heading', attrs: { level: 4 }, content: [text('x')] });
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects an iframe node', () => {
    expect(richTextDocSchema.safeParse(docWith({ type: 'iframe' })).success).toBe(false);
  });

  it('rejects an unknown node nested in a list item', () => {
    const doc = docWith({
      type: 'bulletList',
      content: [{ type: 'listItem', content: [{ type: 'iframe' }] }],
    });
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects an extra style attribute', () => {
    const doc = docWith({ type: 'paragraph', attrs: { style: 'color:red' }, content: [text('x')] });
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects an extra attribute on a link mark', () => {
    const doc = docWith(
      paragraph(text('x', [{ type: 'link', attrs: { href: 'https://a.co', onclick: 'x()' } }])),
    );
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects an HTML string instead of a document', () => {
    expect(richTextDocSchema.safeParse('<p>hello</p>').success).toBe(false);
  });

  it('rejects a document larger than 64 KB', () => {
    const doc = docWith(paragraph(text('a'.repeat(65_536))));
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('counts UTF-8 bytes, not characters', () => {
    // 25_000 three-byte characters are 75 KB of UTF-8 but only 25 K characters.
    const doc = docWith(paragraph(text('€'.repeat(25_000))));
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });

  it('accepts a document just under the limit', () => {
    const doc = docWith(paragraph(text('a'.repeat(60_000))));
    expect(richTextDocSchema.safeParse(doc).success).toBe(true);
  });
});

const linkWith = (attrs: Record<string, unknown>) =>
  docWith(paragraph(text('x', [{ type: 'link', attrs: { href: 'https://a.co', ...attrs } }])));

describe('richTextDocSchema link attributes', () => {
  it('accepts the link the editor writes', () => {
    const doc = linkWith({ target: '_blank', rel: 'noopener noreferrer nofollow', class: null });
    expect(richTextDocSchema.safeParse(doc).success).toBe(true);
  });

  it('accepts a link without target, rel and class', () => {
    expect(richTextDocSchema.safeParse(linkWith({})).success).toBe(true);
  });

  it('rejects rel opener', () => {
    expect(richTextDocSchema.safeParse(linkWith({ rel: 'opener' })).success).toBe(false);
  });

  it('rejects another target', () => {
    expect(richTextDocSchema.safeParse(linkWith({ target: '_self' })).success).toBe(false);
  });

  it('rejects a non-null class', () => {
    const doc = linkWith({ class: 'fixed inset-0 z-50 opacity-0' });
    expect(richTextDocSchema.safeParse(doc).success).toBe(false);
  });
});

const nestedQuotes = (levels: number) => {
  let node: Record<string, unknown> = { type: 'blockquote' };
  for (let i = 1; i < levels; i++) node = { type: 'blockquote', content: [node] };
  return { type: 'doc', content: [node] };
};

describe('richTextDocSchema nesting depth', () => {
  it('accepts nesting exactly at the depth limit', () => {
    expect(richTextDocSchema.safeParse(nestedQuotes(RICH_TEXT_MAX_DEPTH)).success).toBe(true);
  });

  it('rejects nesting one level over the limit', () => {
    expect(richTextDocSchema.safeParse(nestedQuotes(RICH_TEXT_MAX_DEPTH + 1)).success).toBe(false);
  });

  it.each([2000, 5000])('returns a failure instead of throwing for %i nested blockquotes', (n) => {
    const result = richTextDocSchema.safeParse(nestedQuotes(n));
    expect(result.success).toBe(false);
  });
});

describe('commentDocSchema', () => {
  const uuid = '3f2b8c1e-5a4d-4c7e-9b1a-2d6e8f0a1b3c';
  const mention = (attrs: Record<string, unknown> = { id: uuid, label: 'Vera' }) => ({
    type: 'mention',
    attrs,
  });
  const doc = (...content: unknown[]) => ({ type: 'doc', content });

  it('accepts bold text, a bullet list, an https link and a mention', () => {
    const result = commentDocSchema.safeParse(
      doc(
        paragraph(
          text('Hi '),
          mention({ id: uuid, label: 'Vera', mentionSuggestionChar: '@' }),
          text(' bold', [{ type: 'bold' }]),
          text(' site', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
        ),
        { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one'))] }] },
      ),
    );
    expect(result.success).toBe(true);
  });

  it('accepts a comment that holds only a mention', () => {
    expect(commentDocSchema.safeParse(doc(paragraph(mention()))).success).toBe(true);
  });

  it('rejects one empty paragraph', () => {
    expect(commentDocSchema.safeParse(doc({ type: 'paragraph' })).success).toBe(false);
  });

  it('rejects a paragraph of spaces', () => {
    expect(commentDocSchema.safeParse(doc(paragraph(text('   \n ')))).success).toBe(false);
  });

  it('rejects a javascript link', () => {
    const result = commentDocSchema.safeParse(
      doc(paragraph(text('x', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]))),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a mention with a non-UUID id', () => {
    const result = commentDocSchema.safeParse(
      doc(paragraph(mention({ id: 'vera', label: 'Vera' }))),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a mention with an extra attribute', () => {
    const result = commentDocSchema.safeParse(
      doc(paragraph(mention({ id: uuid, label: 'Vera', style: 'x' }))),
    );
    expect(result.success).toBe(false);
  });

  it('rejects a document over 64 KB', () => {
    const result = commentDocSchema.safeParse(doc(paragraph(text('a'.repeat(70_000)))));
    expect(result.success).toBe(false);
  });

  it('richTextDocSchema still rejects the mention node', () => {
    expect(richTextDocSchema.safeParse(doc(paragraph(mention()))).success).toBe(false);
  });
});
