import { zodResolver } from '@hookform/resolvers/zod';
import type { AcceptanceCriterion } from '@takt/contracts';
import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { criterionFormSchema, type CriterionFormValues } from '../model/criterion-form';
import { InlineEditorForm } from './inline-editor-form';

interface AcceptanceCriteriaProps {
  criteria: AcceptanceCriterion[];
  canEdit: boolean;
  /** Saves the whole list. The list shows the change at once and goes back when it fails. */
  onChange: (criteria: AcceptanceCriterion[]) => Promise<unknown>;
}

function CriterionTextEditor({
  text,
  onSave,
  onClose,
}: {
  text: string;
  onSave: (text: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation('issue');
  const errorId = useId();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CriterionFormValues>({
    resolver: zodResolver(criterionFormSchema),
    defaultValues: { text },
  });
  const save = handleSubmit(async ({ text: next }) => {
    try {
      if (next.trim() !== text) await onSave(next.trim());
      onClose();
    } catch {
      // The mutation told the user. The editor stays open with the typed text.
    }
  });
  return (
    <InlineEditorForm saving={isSubmitting} onSave={() => void save()} onCancel={onClose}>
      <Input
        autoFocus
        aria-label={t('criteria.text')}
        aria-invalid={Boolean(errors.text)}
        aria-describedby={errors.text ? errorId : undefined}
        {...register('text')}
      />
      <FormFieldError id={errorId} message={errors.text?.message} />
    </InlineEditorForm>
  );
}

function AddCriterionField({ onAdd }: { onAdd: (text: string) => void }) {
  const { t } = useTranslation('issue');
  const errorId = useId();
  const [text, setText] = useState('');
  const [tooLong, setTooLong] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        value={text}
        placeholder={t('criteria.add')}
        aria-label={t('criteria.add')}
        aria-invalid={tooLong}
        aria-describedby={tooLong ? errorId : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setTooLong(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          const next = text.trim();
          if (!next) return;
          if (criterionFormSchema.safeParse({ text: next }).success) {
            onAdd(next);
            setText('');
          } else {
            setTooLong(true);
          }
        }}
      />
      <FormFieldError id={errorId} message={tooLong ? 'issue:criteria.tooLong' : undefined} />
    </div>
  );
}

/**
 * The acceptance criteria as a checklist. With `edit_issues` a criterion can be added, ticked,
 * removed and have its text changed in an inline editor. Each change saves the whole list.
 */
export function AcceptanceCriteria({ criteria, canEdit, onChange }: AcceptanceCriteriaProps) {
  const { t } = useTranslation('issue');
  const [editing, setEditing] = useState<number | null>(null);

  function replaceAt(index: number, next: AcceptanceCriterion) {
    return onChange(criteria.map((criterion, i) => (i === index ? next : criterion)));
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-medium">{t('sections.criteria')}</h3>
      {criteria.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {criteria.map((criterion, index) => (
            <li key={index} className="flex items-start gap-2">
              <Checkbox
                checked={criterion.done}
                disabled={!canEdit}
                aria-label={criterion.text}
                className="mt-0.5"
                onCheckedChange={(done) => {
                  void replaceAt(index, { ...criterion, done: done === true }).catch(() => {});
                }}
              />
              {canEdit && editing === index ? (
                <div className="min-w-0 flex-1">
                  <CriterionTextEditor
                    text={criterion.text}
                    onSave={(text) => replaceAt(index, { ...criterion, text })}
                    onClose={() => setEditing(null)}
                  />
                </div>
              ) : canEdit ? (
                <>
                  <button
                    type="button"
                    className="-mx-1 min-w-0 flex-1 rounded-md px-1 text-left break-words hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    onClick={() => setEditing(index)}
                  >
                    {criterion.text}
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('criteria.remove')}
                    onClick={() => {
                      setEditing(null);
                      void onChange(criteria.filter((_, i) => i !== index)).catch(() => {});
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              ) : (
                <span className="min-w-0 break-words">{criterion.text}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t('empty.criteria')}</p>
      )}
      {canEdit ? (
        <AddCriterionField
          onAdd={(text) => void onChange([...criteria, { text, done: false }]).catch(() => {})}
        />
      ) : null}
    </section>
  );
}
