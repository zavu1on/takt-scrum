import type { JSONContent } from '@tiptap/react';
import { commentDocSchema, richTextDocSchema } from '@takt/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { z } from 'zod';
import userEvent from '@testing-library/user-event';
import { RichTextEditor } from './rich-text-editor';

/** Renders the editor and returns a getter of the last document it reported. */
function renderEditor() {
  let last: JSONContent | null = null;
  render(
    <RichTextEditor
      value={null}
      onChange={(doc) => {
        last = doc;
      }}
      aria-label="Описание"
    />,
  );
  return { doc: () => last, textbox: () => screen.getByRole('textbox', { name: 'Описание' }) };
}

// z.infer of the recursive schema fails with TS2589, so the schema is used as a plain ZodType.
const docSchema = richTextDocSchema as unknown as z.ZodType;
const isValidDoc = (doc: unknown) => docSchema.safeParse(doc).success;

describe('RichTextEditor', () => {
  it('produces a document the contract accepts after the heading button', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await user.click(editor.textbox());
    await user.keyboard('Контекст');
    await user.click(screen.getByRole('button', { name: 'Заголовок' }));

    await waitFor(() => expect(editor.doc()?.content?.[0]?.type).toBe('heading'));
    expect(isValidDoc(editor.doc())).toBe(true);
  });

  it.each([
    ['Маркированный список', 'bulletList'],
    ['Чек-лист', 'taskList'],
    ['Блок кода', 'codeBlock'],
  ])('produces a valid document after the "%s" button', async (name, nodeType) => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await user.click(editor.textbox());
    await user.keyboard('Проверить логи');
    await user.click(screen.getByRole('button', { name }));

    await waitFor(() => expect(editor.doc()?.content?.[0]?.type).toBe(nodeType));
    expect(isValidDoc(editor.doc())).toBe(true);
  });

  it('adds https:// to an address typed without a scheme', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await user.click(editor.textbox());
    await user.click(screen.getByRole('button', { name: 'Ссылка' }));
    await user.type(await screen.findByLabelText('Адрес ссылки'), 'example.com');
    await user.click(screen.getByRole('button', { name: 'Применить' }));

    await waitFor(() => expect(JSON.stringify(editor.doc())).toContain('"href":"https://example.com"'));
    expect(isValidDoc(editor.doc())).toBe(true);
  });

  it('does not make a link of a javascript: address', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await user.click(editor.textbox());
    await user.click(screen.getByRole('button', { name: 'Ссылка' }));
    await user.type(await screen.findByLabelText('Адрес ссылки'), 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: 'Применить' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(editor.doc()).toBeNull();
  });
});

const commentSchema = commentDocSchema as unknown as z.ZodType;
const candidates = [
  { id: '3f6c1e0a-6a6e-4a0e-9d7e-0d6f6a1d2c11', label: 'Анна', avatarUrl: null },
  { id: '5b1d2f3c-7a8e-4b9f-8c1d-2e3f4a5b6c7d', label: 'Вера', avatarUrl: null },
  { id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', label: 'Дина', avatarUrl: null },
];

/** Renders an editor with the mentions prop, with a parent that observes Escape. */
function renderMentionEditor() {
  let last: JSONContent | null = null;
  const onParentKeyDown = vi.fn();
  render(
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- observes bubbling of Escape in the test
    <div onKeyDown={(event) => onParentKeyDown(event.key)}>
      <RichTextEditor
        value={null}
        onChange={(doc) => {
          last = doc;
        }}
        mentions={{ candidates }}
        aria-label="Комментарий"
      />
    </div>,
  );
  return { doc: () => last, onParentKeyDown, textbox: () => screen.getByRole('textbox', { name: 'Комментарий' }) };
}

describe('RichTextEditor mentions', () => {
  it('inserts a chip of the filtered member on Enter, and the document passes commentDocSchema', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@Ве');

    const list = await screen.findByRole('listbox');
    expect(within(list).getAllByRole('option')).toHaveLength(1);
    expect(within(list).getByRole('option', { name: 'Вера' })).toBeInTheDocument();
    await user.keyboard('{Enter}');

    expect(await within(editor.textbox()).findByText('@Вера')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await waitFor(() => expect(commentSchema.safeParse(editor.doc()).success).toBe(true));
    expect(JSON.stringify(editor.doc())).toContain('"label":"Вера"');
  });

  it('opens the list on @ with every candidate, filters case-insensitively and moves the selection', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@');
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(await within(editor.textbox()).findByText('@Вера')).toBeInTheDocument();
  });

  it('matches a part of the name without case', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@ИН');
    expect(await screen.findByRole('option', { name: 'Дина' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('inserts the chip on click', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@');
    await user.click(await screen.findByRole('option', { name: 'Дина' }));
    expect(await within(editor.textbox()).findByText('@Дина')).toBeInTheDocument();
  });

  it('closes only the list on Escape, and keeps the typed text and does not bubble', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@Ве');
    await screen.findByRole('listbox');
    editor.onParentKeyDown.mockClear();
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(editor.textbox()).toHaveTextContent('@Ве');
    expect(editor.onParentKeyDown).not.toHaveBeenCalledWith('Escape');
  });

  it('shows "Никого не найдено" when nobody matches', async () => {
    const user = userEvent.setup();
    const editor = renderMentionEditor();
    await user.click(editor.textbox());
    await user.keyboard('@Юрий');
    expect(await screen.findByText('Никого не найдено')).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('does not open a list or create mentions without the mentions prop', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await user.click(editor.textbox());
    await user.keyboard('@Ве');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await waitFor(() => expect(isValidDoc(editor.doc())).toBe(true));
    expect(JSON.stringify(editor.doc())).not.toContain('mention');
  });
});
