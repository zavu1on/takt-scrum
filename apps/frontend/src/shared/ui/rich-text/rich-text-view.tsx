import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { cn } from '@/shared/lib/utils';
import { RICH_TEXT_CONTENT_CLASS } from './rich-text-content';
import { richTextExtensions } from './rich-text-extensions';
import { mentionExtension } from './rich-text-mention';

const viewExtensions = [...richTextExtensions, mentionExtension];

/**
 * Shows a rich text document without editing. It renders through Tiptap and not through
 * `generateHTML`, so the stored document never reaches the page as raw HTML.
 */
export function RichTextView({ doc, className }: { doc: JSONContent; className?: string }) {
  const editor = useEditor(
    {
      extensions: viewExtensions,
      content: doc,
      editable: false,
      immediatelyRender: true,
      editorProps: { attributes: { role: 'document' } },
    },
    [doc],
  );
  return (
    <EditorContent editor={editor} className={cn(RICH_TEXT_CONTENT_CLASS, '[&_.ProseMirror]:outline-none', className)} />
  );
}
