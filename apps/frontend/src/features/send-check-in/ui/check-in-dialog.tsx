import type { Sprint } from '@takt/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { checkInDraftQuery } from '@/entities/check-in';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Skeleton } from '@/shared/ui/skeleton';
import { Textarea } from '@/shared/ui/textarea';
import {
  checkInRefusal,
  useIsSendingCheckIn,
  useSendCheckInMutation,
} from '../api/use-send-check-in-mutation';
import {
  checkInFormSchema,
  toCheckInRequest,
  type CheckInFormValues,
} from '../model/check-in-form';
import { draftText } from '../model/draft-text';
import { ConfidenceScale } from './confidence-scale';

interface CheckInDialogContentProps {
  organizationId: string;
  projectKey: string;
  sprint: Pick<Sprint, 'id' | 'name'>;
  /** Called when the check-in of today exists. */
  onSent: () => void;
  onClose: () => void;
}

/** The content of the «Чек-ин» dialog. The form appears when the draft has loaded or failed. */
export function CheckInDialogContent({
  organizationId,
  projectKey,
  sprint,
  onSent,
  onClose,
}: CheckInDialogContentProps) {
  const { t } = useTranslation('checkIns');
  const sending = useIsSendingCheckIn(sprint.id);
  return (
    <DialogContent
      showCloseButton={!sending}
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120"
    >
      <DialogHeader>
        <DialogTitle>{t('button')}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{sprint.name}</DialogDescription>
      </DialogHeader>
      <DraftedCheckInForm
        organizationId={organizationId}
        projectKey={projectKey}
        sprintId={sprint.id}
        onSent={onSent}
        onClose={onClose}
      />
    </DialogContent>
  );
}

const TEXT_FIELDS = [
  { name: 'doneText', label: 'fields.done' },
  { name: 'planText', label: 'fields.plan' },
  { name: 'blockersText', label: 'fields.blockers' },
] as const;

function DraftedCheckInForm({
  organizationId,
  projectKey,
  sprintId,
  ...formProps
}: {
  organizationId: string;
  projectKey: string;
  sprintId: string;
  onSent: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('issue');
  const draft = useQuery(checkInDraftQuery(organizationId, projectKey, sprintId));
  // Latched from the first answer: a later refetch must neither replace what the user has typed
  // nor bring back the skeleton in place of the form.
  const [initial, setInitial] = useState<{ doneText: string; draftFailed: boolean }>();
  if (!initial && !draft.isPending) {
    setInitial({
      doneText: draftText(draft.data?.issues ?? [], (status) => t(`status.${status}`)),
      draftFailed: draft.isError,
    });
  }
  const send = useSendCheckInMutation(organizationId, projectKey, sprintId);
  return initial ? <CheckInForm {...initial} {...formProps} send={send} /> : <FormSkeleton />;
}

function FormSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      {TEXT_FIELDS.map(({ name }) => (
        <div key={name} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-16 w-full" />
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-22 w-full" />
      </div>
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

interface CheckInFormProps {
  doneText: string;
  draftFailed: boolean;
  send: ReturnType<typeof useSendCheckInMutation>;
  onSent: () => void;
  onClose: () => void;
}

function CheckInForm({ doneText, draftFailed, send, onSent, onClose }: CheckInFormProps) {
  const { t } = useTranslation('checkIns');
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CheckInFormValues>({
    resolver: zodResolver(checkInFormSchema),
    defaultValues: { doneText, planText: '', blockersText: '', confidence: '' },
  });
  async function onSubmit(values: CheckInFormValues) {
    // Built outside the `try`: the `catch` is only for the errors of the request.
    const request = toCheckInRequest(values);
    try {
      await send.mutateAsync(request);
    } catch (error) {
      const refusal = checkInRefusal(error);
      // Any other error stays in the form, under the fields.
      if (!refusal) return;
      toast.info(t(`refusal.${refusal}`));
      if (refusal === 'alreadySent') onSent();
      onClose();
      return;
    }
    toast.success(t('form.sent'));
    onSent();
    onClose();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        {draftFailed && <Alert>{t('form.draftFailed')}</Alert>}
        {TEXT_FIELDS.map(({ name, label }) => {
          const id = `check-in-${name}`;
          const error = errors[name];
          return (
            <Field key={name} data-invalid={!!error}>
              <FieldLabel htmlFor={id}>{t(label)}</FieldLabel>
              <Textarea
                id={id}
                className="max-h-48"
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                {...register(name)}
              />
              {error && <FormFieldError id={`${id}-error`} message={error.message} />}
            </Field>
          );
        })}
        {/* Not `useController`: fields are focused on error in the order of registration. */}
        <Controller
          control={control}
          name="confidence"
          render={({ field }) => (
            <ConfidenceScale
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.confidence?.message}
              ref={field.ref}
            />
          )}
        />
        {send.isError && <Alert variant="destructive">{t('form.failed')}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={send.isPending} onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button type="submit" disabled={send.isPending}>
            {send.isPending && <Loader2 className="animate-spin" />}
            {t('form.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
