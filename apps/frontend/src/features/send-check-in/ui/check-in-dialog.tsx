import type { Sprint } from '@takt/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { checkInDraftQuery } from '@/entities/check-in';
import { boardQuery } from '@/entities/issue';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Skeleton } from '@/shared/ui/skeleton';
import { Textarea } from '@/shared/ui/textarea';
import {
  checkInRefusal,
  unavailableIssueIds,
  useIsSendingCheckIn,
  useSendCheckInMutation,
} from '../api/use-send-check-in-mutation';
import {
  checkInFormSchema,
  toCheckInRequest,
  type CheckInFormValues,
} from '../model/check-in-form';
import { draftText } from '../model/draft-text';
import { BlockConfirmation } from './block-confirmation';
import { ConfidenceScale } from './confidence-scale';
import { LinkedIssuesField } from './linked-issues-field';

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
  return initial ? (
    <CheckInForm
      {...initial}
      {...formProps}
      organizationId={organizationId}
      projectKey={projectKey}
      sprintId={sprintId}
      send={send}
    />
  ) : (
    <FormSkeleton />
  );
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
  organizationId: string;
  projectKey: string;
  sprintId: string;
  doneText: string;
  draftFailed: boolean;
  send: ReturnType<typeof useSendCheckInMutation>;
  onSent: () => void;
  onClose: () => void;
}

function CheckInForm({
  organizationId,
  projectKey,
  sprintId,
  doneText,
  draftFailed,
  send,
  onSent,
  onClose,
}: CheckInFormProps) {
  const { t } = useTranslation('checkIns');
  const queryClient = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    trigger,
    setValue,
    formState: { errors, isSubmitted },
  } = useForm<CheckInFormValues>({
    resolver: zodResolver(checkInFormSchema),
    defaultValues: { doneText, planText: '', blockersText: '', linkedIssues: [], confidence: '' },
  });
  // The checked values that wait for «Заблокировать и отправить».
  const [confirming, setConfirming] = useState<CheckInFormValues>();
  const submitButton = useRef<HTMLButtonElement>(null);
  // The keys of the issues that the last refusal has removed from the choice.
  const [dropped, setDropped] = useState<string>();
  /** Removes the issues that the server cannot block, and remembers their keys for the message. */
  function drop(issues: CheckInFormValues['linkedIssues'], ids: string[]) {
    const unavailable = issues.filter((issue) => ids.includes(issue.id));
    if (unavailable.length === 0) return;
    setDropped(unavailable.map((issue) => issue.key).join(', '));
    setValue(
      'linkedIssues',
      issues.filter((issue) => !ids.includes(issue.id)),
    );
  }
  async function sendCheckIn(values: CheckInFormValues) {
    setDropped(undefined);
    // Built outside the `try`: the `catch` is only for the errors of the request.
    const request = toCheckInRequest(values);
    try {
      await send.mutateAsync(request);
    } catch (error) {
      setConfirming(undefined);
      drop(values.linkedIssues, unavailableIssueIds(error));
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
  function onSubmit(values: CheckInFormValues) {
    if (values.linkedIssues.length === 0) return sendCheckIn(values);
    // The issue may have been blocked or unblocked since it was chosen.
    const board = queryClient.getQueryData(boardQuery(organizationId, projectKey).queryKey);
    const marks = new Map(board?.issues.map((issue) => [issue.id, issue.blocker !== null]));
    setConfirming({
      ...values,
      linkedIssues: values.linkedIssues.map((issue) => ({
        ...issue,
        blocked: marks.get(issue.id) ?? issue.blocked,
      })),
    });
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
              {name === 'blockersText' && (
                <Controller
                  control={control}
                  name="linkedIssues"
                  render={({ field }) => (
                    <LinkedIssuesField
                      organizationId={organizationId}
                      projectKey={projectKey}
                      sprintId={sprintId}
                      value={field.value}
                      onChange={(issues) => {
                        field.onChange(issues);
                        // The rules of the text depend on the choice.
                        if (isSubmitted) void trigger('blockersText');
                      }}
                    />
                  )}
                />
              )}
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
        {send.isError && (
          <Alert variant="destructive">
            {dropped ? t('issues.unavailable', { keys: dropped }) : t('form.failed')}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={send.isPending} onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button ref={submitButton} type="submit" disabled={send.isPending}>
            {send.isPending && <Loader2 className="animate-spin" />}
            {t('form.submit')}
          </Button>
        </div>
      </FieldGroup>
      <BlockConfirmation
        block={confirming}
        sending={send.isPending}
        onConfirm={() => confirming && void sendCheckIn(confirming)}
        onCancel={() => setConfirming(undefined)}
        returnFocus={submitButton}
      />
    </form>
  );
}
