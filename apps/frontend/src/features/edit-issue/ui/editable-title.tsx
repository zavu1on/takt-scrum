import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState, type Ref } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { SheetTitle } from '@/shared/ui/sheet';
import { issueTitleFormSchema, type IssueTitleFormValues } from '../model/issue-title-form';
import { InlineEditorForm } from './inline-editor-form';

interface EditableTitleProps {
  title: string;
  /** Whether the user has `edit_issues`. The title is plain text otherwise. */
  canEdit: boolean;
  ref?: Ref<HTMLHeadingElement>;
  /** Saves the new title. It rejects when the server refuses, and the editor stays open then. */
  onSave: (title: string) => Promise<unknown>;
}

const TITLE_CLASS = 'font-display text-xl leading-tight font-bold break-words outline-none';

/**
 * The title of the card. A click or `Enter` on it opens an inline editor. The editor closes after
 * the server answers and stays open with the typed text when the save fails.
 */
export function EditableTitle({ title, canEdit, ref, onSave }: EditableTitleProps) {
  const { t } = useTranslation('issue');
  const [editing, setEditing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<IssueTitleFormValues>({
    resolver: zodResolver(issueTitleFormSchema),
    defaultValues: { title },
  });

  function close() {
    setEditing(false);
    // The editor takes the focus with it, so the title gets it back.
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  const save = handleSubmit(async ({ title: next }) => {
    const trimmed = next.trim();
    if (trimmed === title) return close();
    try {
      await onSave(trimmed);
      close();
    } catch {
      // The mutation told the user. The editor stays open with the typed text.
    }
  });

  if (!canEdit) {
    return (
      <SheetTitle ref={ref} tabIndex={-1} className={TITLE_CLASS}>
        {title}
      </SheetTitle>
    );
  }
  if (editing) {
    return (
      <>
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <InlineEditorForm
          saving={isSubmitting}
          onSave={() => void save()}
          onCancel={() => {
            reset({ title });
            close();
          }}
        >
          <Input
            autoFocus
            aria-label={t('title.label')}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'issue-title-error' : undefined}
            {...register('title')}
          />
          <FormFieldError id="issue-title-error" message={errors.title?.message} />
        </InlineEditorForm>
      </>
    );
  }
  return (
    <SheetTitle ref={ref} tabIndex={-1} className={TITLE_CLASS}>
      <button
        ref={triggerRef}
        type="button"
        className="-mx-1 rounded-md px-1 text-left break-words hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        onClick={() => {
          reset({ title });
          setEditing(true);
        }}
      >
        {title}
      </button>
    </SheetTitle>
  );
}
