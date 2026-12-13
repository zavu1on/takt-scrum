import { useId, useState, type KeyboardEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FieldError } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { useCreateIssueMutation } from '../api/use-create-issue-mutation';
import { parseQuickIssueInput, type QuickIssueError } from '../model/parse-quick-issue-input';

interface QuickIssueInputProps {
  organizationId: string;
  projectKey: string;
  onClose: () => void;
  ref?: Ref<HTMLInputElement>;
}

/**
 * The field «Новая задача». `Enter` creates an issue from the text with its `/type` and `#points`
 * prefixes, clears the field and keeps the focus. `Esc` closes the field.
 */
export function QuickIssueInput({
  organizationId,
  projectKey,
  onClose,
  ref,
}: QuickIssueInputProps) {
  const { t } = useTranslation('backlog');
  const create = useCreateIssueMutation(organizationId, projectKey);
  const [text, setText] = useState('');
  const [error, setError] = useState<QuickIssueError | null>(null);
  const hintId = useId();
  const errorId = useId();

  function submit() {
    const parsed = parseQuickIssueInput(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const submitted = text;
    setText('');
    create.mutate(parsed.value, {
      onError: () => {
        toast.error(t('quick.failed'));
        // The user may have started the next issue, and that text must not be lost.
        setText((current) => (current === '' ? submitted : current));
      },
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Input
        ref={ref}
        autoFocus
        autoComplete="off"
        aria-label={t('quick.label')}
        placeholder={t('quick.label')}
        aria-invalid={error !== null}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {t('quick.hint')}
      </p>
      {error && <FieldError id={errorId}>{t(`quick.errors.${error}`)}</FieldError>}
    </div>
  );
}
