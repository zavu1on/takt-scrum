import type { JSONContent } from '@tiptap/react';
import { richTextDocSchema } from '@takt/contracts';
import { render, screen, waitFor } from '@testing-library/react';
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
