import type { CompleteSprintRequest, Sprint } from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PulseReadingLine } from '@/entities/pulse';
import { formatSprintDates, SprintCompletionLine } from '@/entities/sprint';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Skeleton } from '@/shared/ui/skeleton';
import {
  isAlreadyCompleted,
  useCompleteSprintMutation,
  useInvalidateAfterCompletion,
  useIsCompletingSprint,
} from '../api/use-complete-sprint-mutation';
import { useCompletionData } from '../api/use-completion-data';
import { DestinationChoice, type Destination } from './destination-choice';
import { OpenIssueList } from './open-issue-list';

interface CompleteSprintDialogProps {
  organizationId: string;
  projectKey: string;
  sprint: Sprint;
  onCompleted: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The «Завершить «<спринт>»» dialog. */
export function CompleteSprintDialog({
  open,
  onOpenChange,
  ...contentProps
}: CompleteSprintDialogProps) {
  const { t } = useTranslation('sprints');
  const completing = useIsCompletingSprint(contentProps.sprint.id);
  return (
    // The completion cannot be undone, so the user cannot leave the dialog while it runs. This
    // guards Esc and a click outside. The content closes the dialog itself and passes by.
    <Dialog open={open} onOpenChange={(next) => !completing && onOpenChange(next)}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={!completing}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120"
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">
            {t('complete.title', { name: contentProps.sprint.name })}
          </DialogTitle>
        </DialogHeader>
        {/* Radix unmounts the content on close, so every opening reads the data again. */}
        <CompleteSprintContent
          {...contentProps}
          isOpen={open}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

type CompleteSprintContentProps = Omit<CompleteSprintDialogProps, 'open' | 'onOpenChange'> & {
  /** `false` while the closing dialog is still on the screen. */
  isOpen: boolean;
  onClose: () => void;
};

function CompleteSprintContent({
  organizationId,
  projectKey,
  sprint,
  onCompleted,
  isOpen,
  onClose,
}: CompleteSprintContentProps) {
  const { t, i18n } = useTranslation('sprints');
  const [destination, setDestination] = useState<Destination>('backlog');
  const { data, failed, gone, retry, pulse, pulseFailed } = useCompletionData(
    organizationId,
    projectKey,
    sprint.id,
  );
  const invalidate = useInvalidateAfterCompletion(organizationId, projectKey);

  function nextSprintLabel({ planned, newSprint }: NonNullable<typeof data>) {
    const target = planned ?? newSprint;
    if (!target) return null;
    const dates = formatSprintDates(target.startDate, target.endDate, i18n.language);
    return planned
      ? t('complete.toPlanned', { name: planned.name, dates })
      : t('complete.toNew', { name: t('defaultName', { number: newSprint!.number }), dates });
  }

  const label = data && nextSprintLabel(data);
  const complete = useCompleteSprintMutation(organizationId, projectKey, sprint.id);

  function leaveCompletedSprint() {
    // One id, so that two callers cannot show the notification twice.
    toast.info(t('complete.alreadyCompleted'), { id: `sprint-completed-${sprint.id}` });
    onClose();
    onCompleted();
  }

  const onGone = useEffectEvent(() => {
    void invalidate();
    leaveCompletedSprint();
  });
  // A closed dialog must not navigate. The own completion also removes the sprint from the board,
  // and it is not the news that someone else has completed it.
  const completedByOther = gone && isOpen && !complete.isPending && !complete.isSuccess;
  useEffect(() => {
    if (completedByOther) onGone();
  }, [completedByOther]);

  // The server takes the name only when it has no planned sprint. With a planned sprint the
  // request still needs a valid one, so it gets the name of that sprint.
  function completionRequest({
    summary,
    planned,
    newSprint,
  }: NonNullable<typeof data>): CompleteSprintRequest {
    // Without open issues there is no choice on the screen, so an earlier one does not count.
    if (summary.openIssues.length === 0 || destination === 'backlog') {
      return { openIssuesTo: 'backlog' };
    }
    const newSprintName = planned?.name ?? t('defaultName', { number: newSprint!.number });
    return { openIssuesTo: 'next_sprint', newSprintName };
  }

  async function onSubmit() {
    if (!data) return;
    // Built outside the `try`: the `catch` is only for the errors of the request.
    const request = completionRequest(data);
    try {
      await complete.mutateAsync(request);
    } catch (error) {
      // Any other error stays in the dialog, under the choice.
      if (isAlreadyCompleted(error)) leaveCompletedSprint();
      return;
    }
    onClose();
    onCompleted();
  }

  return (
    // The dialog is a grid: without `min-w-0` a long word would widen it past the screen.
    <div className="flex min-w-0 flex-col gap-4">
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <Alert variant="destructive">{t('complete.loadFailed')}</Alert>
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            {t('complete.retry')}
          </Button>
        </div>
      ) : data ? (
        <>
          <SprintCompletionLine
            committed={data.summary.committed}
            completed={data.summary.completed}
          />
          {pulseFailed ? (
            <p className="text-muted-foreground">{t('reading.failed', { ns: 'pulse' })}</p>
          ) : pulse ? (
            <PulseReadingLine reading={pulse} />
          ) : (
            <div aria-busy="true">
              <Skeleton className="h-6 w-64 max-w-full" />
            </div>
          )}
          {data.summary.openIssues.length > 0 ? (
            <OpenIssueList issues={data.summary.openIssues} />
          ) : (
            <p className="text-muted-foreground">{t('complete.noOpen')}</p>
          )}
          {label && data.summary.openIssues.length > 0 && (
            <DestinationChoice
              value={destination}
              onChange={setDestination}
              nextSprintLabel={label}
            />
          )}
        </>
      ) : (
        <div aria-busy="true" className="flex flex-col gap-3">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
      {complete.isError && <Alert variant="destructive">{t('complete.failed')}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={complete.isPending} onClick={onClose}>
          {t('complete.cancel')}
        </Button>
        <Button
          type="button"
          disabled={!data || complete.isPending}
          onClick={() => void onSubmit()}
        >
          {complete.isPending && <Loader2 className="animate-spin" />}
          {t('complete.submit')}
        </Button>
      </div>
    </div>
  );
}
