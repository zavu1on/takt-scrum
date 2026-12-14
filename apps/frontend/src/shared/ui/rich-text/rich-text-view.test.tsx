import type { JSONContent } from '@tiptap/react';
import { render, screen } from '@testing-library/react';
import { RichTextView } from './rich-text-view';

const doc: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Контекст' }] },
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Первый' }] }] },
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Второй' }] }] },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Сайт',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        },
      ],
    },
  ],
};

describe('RichTextView', () => {
  it('shows the heading, the list and the link that opens in a new tab, without editing', () => {
    render(<RichTextView doc={doc} />);

    expect(screen.getByRole('heading', { name: 'Контекст', level: 2 })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    const link = screen.getByRole('link', { name: 'Сайт' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(document.querySelector('[contenteditable="true"]')).toBeNull();
  });

  it('ignores the target, the rel and the class stored in a link', () => {
    const hostile: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Сайт',
              marks: [
                {
                  type: 'link',
                  attrs: {
                    href: 'https://example.com',
                    rel: 'opener',
                    target: '_self',
                    class: 'fixed inset-0',
                  },
                },
              ],
            },
          ],
        },
      ],
    };
    render(<RichTextView doc={hostile} />);

    const link = screen.getByRole('link', { name: 'Сайт' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).not.toHaveClass('fixed');
  });
});

describe('RichTextView mentions', () => {
  it('shows a mention node as a chip with the name', () => {
    const mentionDoc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Привет, ' },
            { type: 'mention', attrs: { id: '3f6c1e0a-6a6e-4a0e-9d7e-0d6f6a1d2c11', label: 'Вера', mentionSuggestionChar: '@' } },
          ],
        },
      ],
    };
    render(<RichTextView doc={mentionDoc} />);
    const chip = screen.getByText('@Вера');
    expect(chip).toHaveAttribute('data-type', 'mention');
  });
});
