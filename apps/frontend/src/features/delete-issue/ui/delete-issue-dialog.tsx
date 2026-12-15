import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@/shared/api/http';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { useDeleteIssueMutation } from '../api/use-delete-issue-mutation';

interface DeleteIssueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  title: string;
  /** Epics get an extra warning about their children. */
  isEpic: boolean;
  /** Called after the server deleted the issue, for the caller to close the card. */
  onDeleted: () => void;
}

/**
 * The confirmation of a deletion. The issue is deleted only after «Удалить». The dialog waits for
 * the answer and stays open with a message when the request fails.
 */
export function DeleteIssueDialog({
  open,
  onOpenChange,
  organizationId,
  projectKey,
  issueKey,
  title,
  isEpic,
  onDeleted,
}: DeleteIssueDialogProps) {
  const { t } = useTranslation('issue');
  const remove = useDeleteIssueMutation(organizationId, projectKey, issueKey);

  function handleOpenChange(next: boolean) {
    if (remove.isPending) return;
    if (!next) remove.reset();
    onOpenChange(next);
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('delete.title', { key: issueKey })}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2">
              <p className="font-medium text-foreground break-words">{title}</p>
              <p>{t('delete.description')}</p>
              {isEpic && <p>{t('delete.epicDescription')}</p>}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.error && (
          <p role="alert" className="text-sm text-destructive">
            {t('delete.failed')}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>{t('delete.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(event) => {
              // The dialog stays open until the request ends, so a failure can show its message.
              event.preventDefault();
              remove.mutate(undefined, {
                onSuccess: () => {
                  onOpenChange(false);
                  onDeleted();
                },
                // A deleted issue has nothing left to confirm.
                onError: (error) => {
                  if (error instanceof ApiRequestError && error.status === 404) onOpenChange(false);
                },
              });
            }}
          >
            {remove.isPending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : null}
            {t('delete.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
