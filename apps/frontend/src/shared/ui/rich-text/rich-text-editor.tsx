import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import {
  Bold,
  Code,
  FileCode,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { cn } from '@/shared/lib/utils';
import { normalizeHref } from './normalize-href';
import { RICH_TEXT_CONTENT_CLASS } from './rich-text-content';
import type { MentionCandidate } from './mention-list';
import { createMentionSuggestion } from './mention-suggestion';
import { richTextExtensions } from './rich-text-extensions';
import { mentionExtension } from './rich-text-mention';

interface RichTextEditorProps {
  /** The document to edit. `null` starts an empty editor. */
  value: JSONContent | null;
  /** Called with the document after each change, or `null` when the document is empty. */
  onChange: (doc: JSONContent | null) => void;
  'aria-label': string;
  /**
   * The members the author can mention with `@`. Without it the editor never creates mention nodes.
   * The caller passes them, because `shared` does not read project data.
   */
  mentions?: { candidates: MentionCandidate[] };
  autoFocus?: boolean;
  className?: string;
}

interface ToolbarButton {
  name: 'heading' | 'bold' | 'italic' | 'code' | 'codeBlock' | 'bulletList' | 'orderedList' | 'taskList';
  icon: LucideIcon;
  active: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const BUTTONS: ToolbarButton[] = [
  {
    name: 'heading',
    icon: Heading2,
    active: (e) => e.isActive('heading'),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  { name: 'bold', icon: Bold, active: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
  { name: 'italic', icon: Italic, active: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { name: 'code', icon: Code, active: (e) => e.isActive('code'), run: (e) => e.chain().focus().toggleCode().run() },
  { name: 'codeBlock', icon: FileCode, active: (e) => e.isActive('codeBlock'), run: (e) => e.chain().focus().toggleCodeBlock().run() },
  { name: 'bulletList', icon: List, active: (e) => e.isActive('bulletList'), run: (e) => e.chain().focus().toggleBulletList().run() },
  { name: 'orderedList', icon: ListOrdered, active: (e) => e.isActive('orderedList'), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { name: 'taskList', icon: ListChecks, active: (e) => e.isActive('taskList'), run: (e) => e.chain().focus().toggleTaskList().run() },
];

/** The rich text editor with a toolbar. Its documents pass `richTextDocSchema`. */
export function RichTextEditor({ value, onChange, autoFocus, mentions, className, ...rest }: RichTextEditorProps) {
  const { t } = useTranslation();
  const candidatesRef = useRef<MentionCandidate[]>([]);
  candidatesRef.current = mentions?.candidates ?? [];
  const hasMentions = mentions !== undefined;
  // The extensions are read once by useEditor, so the suggestion reads the candidates through a ref.
  const extensions = useMemo(
    () =>
      hasMentions
        ? [
            ...richTextExtensions,
            mentionExtension.configure({ suggestion: createMentionSuggestion(() => candidatesRef.current) }),
          ]
        : richTextExtensions,
    [hasMentions],
  );
  const editor = useEditor({
    extensions,
    content: value,
    autofocus: autoFocus ? 'end' : false,
    immediatelyRender: true,
    // Re-render on selection changes so the pressed state of the buttons follows the cursor.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': rest['aria-label'] },
    },
    onUpdate: ({ editor: current }) =>
      onChange(current.isEmpty ? null : (current.getJSON() as JSONContent)),
  });

  if (!editor) return null;
  return (
    <div className={cn('rounded-lg border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50', className)}>
      <div role="toolbar" aria-label={t('richText.toolbar')} className="flex flex-wrap items-center gap-0.5 border-b border-input p-1">
        {BUTTONS.map(({ name, icon: Icon, active, run }) => (
          <Button
            key={name}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t(`richText.${name}`)}
            aria-pressed={active(editor)}
            className="aria-pressed:bg-muted"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(editor)}
          >
            <Icon aria-hidden />
          </Button>
        ))}
        <LinkButton editor={editor} />
      </div>
      <EditorContent editor={editor} className={cn(RICH_TEXT_CONTENT_CLASS, 'max-h-80 overflow-y-auto px-3 py-2 [&_.ProseMirror]:min-h-20 [&_.ProseMirror]:outline-none')} />
    </div>
  );
}

function LinkButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [invalid, setInvalid] = useState(false);

  function handleOpenChange(next: boolean) {
    if (next) {
      setAddress((editor.getAttributes('link').href as string | undefined) ?? '');
      setInvalid(false);
    }
    setOpen(next);
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    // The form sits inside a parent form on some pages, so the submit must not reach it.
    event.stopPropagation();
    const href = normalizeHref(address);
    if (!href) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    setOpen(false);
  }

  function remove() {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('richText.link')}
          aria-pressed={editor.isActive('link')}
          className="aria-pressed:bg-muted"
          onMouseDown={(event) => event.preventDefault()}
        >
          <Link2 aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <form onSubmit={apply} className="flex flex-col gap-2">
          <label htmlFor="rich-text-link" className="text-sm font-medium">
            {t('richText.linkAddress')}
          </label>
          <Input
            id="rich-text-link"
            value={address}
            placeholder="https://"
            aria-invalid={invalid}
            aria-describedby={invalid ? 'rich-text-link-error' : undefined}
            onChange={(event) => {
              setAddress(event.target.value);
              setInvalid(false);
            }}
          />
          {invalid ? (
            <p id="rich-text-link-error" role="alert" className="text-sm text-destructive">
              {t('richText.linkInvalid')}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            {editor.isActive('link') ? (
              <Button type="button" variant="ghost" size="sm" onClick={remove}>
                {t('richText.linkRemove')}
              </Button>
            ) : null}
            <Button type="submit" size="sm">
              {t('richText.linkApply')}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
