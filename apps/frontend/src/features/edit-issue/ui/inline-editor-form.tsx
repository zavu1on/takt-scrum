import { Loader2 } from 'lucide-react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';

interface InlineEditorFormProps {
  children: ReactNode;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

/**
 * The frame of an inline editor: «Сохранить» and «Отмена» under the field. `Ctrl+Enter` or
 * `Cmd+Enter` saves and `Esc` cancels. The `data-inline-editor` mark tells the card that an `Esc`
 * here belongs to the editor and must not close the card.
 */
export function InlineEditorForm({ children, saving, onSave, onCancel }: InlineEditorFormProps) {
  const { t } = useTranslation('issue');

  // Capture phase: the editor of the description binds `Mod-Enter` itself and would swallow it.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    // A popover of the editor (the link address) is a portal, and its keys reach this form through
    // React. They belong to the popover.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      onSave();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    onSave();
  }

  return (
    <form
      data-inline-editor
      noValidate
      className="flex flex-col gap-2"
      onKeyDownCapture={handleKeyDown}
      onSubmit={handleSubmit}
    >
      {children}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('edit.save')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {t('edit.cancel')}
        </Button>
      </div>
    </form>
  );
}
