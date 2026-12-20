import type { JSONContent } from '@tiptap/react';
import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { RichTextEditor, RichTextView } from '@/shared/ui/rich-text';
import { InlineEditorForm } from './inline-editor-form';

interface EditableDescriptionProps {
  description: JSONContent | null;
  canEdit: boolean;
  /** Saves the document, or `null` for an empty one. It rejects when the server refuses. */
  onSave: (description: JSONContent | null) => Promise<unknown>;
}

/**
 * The description of the card. A click on it opens the rich text editor, and a document with no
 * content is saved as `null`. Without `edit_issues` it is a read-only view.
 */
export function EditableDescription({ description, canEdit, onSave }: EditableDescriptionProps) {
  const { t } = useTranslation('issue');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<JSONContent | null>(description);
  const sectionRef = useRef<HTMLElement>(null);

  function open() {
    setDraft(description);
    setEditing(true);
  }

  function close() {
    setEditing(false);
    // The editor takes the focus with it, so the section gets the focus of its button back.
    requestAnimationFrame(() => sectionRef.current?.querySelector('button')?.focus());
  }

  async function save() {
    setSaving(true);
    try {
      await onSave(draft);
      close();
    } catch {
      // The mutation told the user. The editor stays open with the typed text.
    } finally {
      setSaving(false);
    }
  }

  const heading = <h3 className="font-medium">{t('sections.description')}</h3>;
  if (!canEdit) {
    return (
      <section className="flex flex-col gap-2">
        {heading}
        {description ? (
          <RichTextView doc={description} />
        ) : (
          <p className="text-sm text-muted-foreground">{t('empty.description')}</p>
        )}
      </section>
    );
  }
  if (editing) {
    return (
      <section ref={sectionRef} className="flex flex-col gap-2">
        {heading}
        <InlineEditorForm saving={saving} onSave={() => void save()} onCancel={close}>
          <RichTextEditor
            autoFocus
            value={draft}
            onChange={setDraft}
            aria-label={t('description.label')}
          />
        </InlineEditorForm>
      </section>
    );
  }
  return (
    <section ref={sectionRef} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        {heading}
        {description ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('description.edit')}
            onClick={open}
          >
            <Pencil aria-hidden />
          </Button>
        ) : null}
      </div>
      {description ? (
        // A click on a link in the text follows the link and does not open the editor.
        <div
          className="-mx-2 cursor-text rounded-md px-2 py-1 hover:bg-muted/50"
          onClick={(event) => {
            if (!(event.target instanceof Element && event.target.closest('a'))) open();
          }}
        >
          <RichTextView doc={description} />
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="justify-start text-muted-foreground"
          onClick={open}
        >
          {t('description.add')}
        </Button>
      )}
    </section>
  );
}
