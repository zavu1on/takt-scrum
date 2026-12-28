import { zodResolver } from '@hookform/resolvers/zod';
import { RETRO_CARD_TEXT_MAX, RETRO_CARDS_MAX, type RetroColumn } from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Textarea } from '@/shared/ui/textarea';
import { useAddRetroCardMutation } from '../api/use-add-retro-card-mutation';
import { newCardFormSchema, type NewCardFormValues } from '../model/new-card-form';

interface AddRetroCardFormProps {
  organizationId: string;
  projectKey: string;
  /** The number as it stands in the address. */
  sprintNumber: string;
  column: RetroColumn;
}

/** The field of a new card of one column. `Ctrl+Enter` or `Cmd+Enter` adds it too. */
export function AddRetroCardForm({
  organizationId,
  projectKey,
  sprintNumber,
  column,
}: AddRetroCardFormProps) {
  const { t } = useTranslation('retro');
  const add = useAddRetroCardMutation(organizationId, projectKey, sprintNumber, column);
  const { register, handleSubmit, reset, setFocus, watch, formState } = useForm<NewCardFormValues>({
    resolver: zodResolver(newCardFormSchema),
    mode: 'onChange',
    defaultValues: { text: '' },
  });
  const length = watch('text').length;
  const full =
    add.error instanceof ApiRequestError && add.error.apiError.code === 'RETRO_CARD_LIMIT_REACHED';

  // `isPending` turns true only after a render, and two keys can come before it.
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  const submit = handleSubmit(({ text }) => {
    if (sending.current) return;
    sending.current = true;
    add.mutate(text, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: () => {
        // The disabled button drops the focus to the page. A focus elsewhere is left alone.
        const { activeElement } = document;
        // Before `reset`, which forgets the field until the next render.
        if (activeElement === document.body || form.current?.contains(activeElement)) {
          setFocus('text');
        }
        reset();
      },
    });
  });

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-2"
      onKeyDown={handleKeyDown}
      onSubmit={(event) => void submit(event)}
    >
      <Textarea
        aria-label={t('add.label', { column: t(`columns.${column}`) })}
        maxLength={RETRO_CARD_TEXT_MAX}
        // Not `disabled`: the field keeps the focus, and a success does not wipe newer typing.
        readOnly={add.isPending}
        {...register('text')}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('add.counter', { length, max: RETRO_CARD_TEXT_MAX })}
        </span>
        <Button type="submit" size="sm" disabled={!formState.isValid || add.isPending}>
          {add.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('add.submit')}
        </Button>
      </div>
      {add.error && (
        <p role="alert" className="text-sm text-destructive">
          {full ? t('add.limit', { max: RETRO_CARDS_MAX }) : t('add.failed')}
        </p>
      )}
    </form>
  );
}
