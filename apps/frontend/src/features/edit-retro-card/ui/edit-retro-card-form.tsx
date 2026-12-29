import { zodResolver } from '@hookform/resolvers/zod';
import {
  RETRO_CARD_TEXT_MAX,
  updateRetroCardRequestSchema,
  type RetroCard,
  type UpdateRetroCardRequest,
} from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { isRetroCardGone } from '@/entities/retro';
import { Button } from '@/shared/ui/button';
import { Textarea } from '@/shared/ui/textarea';
import { useEditRetroCardMutation } from '../api/use-edit-retro-card-mutation';

interface EditRetroCardFormProps {
  card: RetroCard;
  organizationId: string;
  projectKey: string;
  /** The number as it stands in the address. */
  sprintNumber: string;
  /**
   * Called after a save and after a cancel.
   * @param hadFocus Tells whether the focus was still here, so the caller may move it on.
   */
  onDone: (hadFocus: boolean) => void;
}

/**
 * The field of an own card with «Сохранить» and «Отмена». `Ctrl+Enter` or `Cmd+Enter` saves and
 * `Esc` cancels. A failure keeps the field and its text.
 */
export function EditRetroCardForm({
  card,
  organizationId,
  projectKey,
  sprintNumber,
  onDone,
}: EditRetroCardFormProps) {
  const { t } = useTranslation('retro');
  const edit = useEditRetroCardMutation(organizationId, projectKey, sprintNumber, card.id);
  const { register, handleSubmit, formState } = useForm<UpdateRetroCardRequest>({
    resolver: zodResolver(updateRetroCardRequestSchema),
    mode: 'onChange',
    defaultValues: { text: card.text },
  });
  // `isPending` turns true only after a render, and two keys can come before it.
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  // The disabled button drops the focus to the page. A focus elsewhere is left alone.
  const done = () =>
    onDone(
      document.activeElement === document.body ||
        Boolean(form.current?.contains(document.activeElement)),
    );

  const submit = handleSubmit(({ text }) => {
    if (sending.current) return;
    sending.current = true;
    edit.mutate(text, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: done,
    });
  });

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    } else if (event.key === 'Escape' && !edit.isPending) {
      event.preventDefault();
      done();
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
        autoFocus
        aria-label={t('card.editLabel')}
        maxLength={RETRO_CARD_TEXT_MAX}
        readOnly={edit.isPending}
        // The author goes on from the end of the text.
        onFocus={(event) => {
          const end = event.target.value.length;
          event.target.setSelectionRange(end, end);
        }}
        {...register('text')}
      />
      {edit.error && (
        <p role="alert" className="text-destructive">
          {isRetroCardGone(edit.error) ? t('card.deletedWhileEditing') : t('card.saveFailed')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!formState.isValid || edit.isPending}>
          {edit.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('card.save')}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={edit.isPending} onClick={done}>
          {t('card.cancel')}
        </Button>
      </div>
    </form>
  );
}
