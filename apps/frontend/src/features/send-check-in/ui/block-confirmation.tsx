import { Loader2 } from 'lucide-react';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import type { LinkedIssueValue } from '../model/check-in-form';

interface BlockConfirmationProps {
  /** What is going to be blocked. `undefined` keeps the dialog closed. */
  block: { blockersText: string; linkedIssues: LinkedIssueValue[] } | undefined;
  sending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Takes the focus back when the dialog closes, as the dialog has no trigger of its own. */
  returnFocus: RefObject<HTMLButtonElement | null>;
}

/** «Заблокировать задачи?»: names the reason and the issues before the check-in is sent. */
export function BlockConfirmation({
  block,
  sending,
  onConfirm,
  onCancel,
  returnFocus,
}: BlockConfirmationProps) {
  const { t } = useTranslation('checkIns');
  return (
    // `Esc` cannot close it while the request runs.
    <AlertDialog open={!!block} onOpenChange={(open) => !open && !sending && onCancel()}>
      <AlertDialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus.current?.focus();
        }}
      >
        {/* Aligned with the list of issues also on a phone, where the header is centred. */}
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle>{t('confirm.title')}</AlertDialogTitle>
          <AlertDialogDescription className="text-pretty wrap-anywhere whitespace-pre-wrap text-foreground">
            {block?.blockersText.trim()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex min-w-0 flex-col gap-2 text-sm">
          {block?.linkedIssues.map((issue) => (
            <li key={issue.id} className="flex flex-col wrap-anywhere">
              <span>{`${issue.key} ${issue.title}`}</span>
              {issue.blocked && (
                <span className="text-muted-foreground">{t('confirm.alreadyBlocked')}</span>
              )}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={sending}>{t('confirm.back')}</AlertDialogCancel>
          {/* Not `AlertDialogAction`: the dialog stays open until the server answers. */}
          <Button type="button" disabled={sending} onClick={onConfirm}>
            {sending && <Loader2 aria-hidden className="animate-spin" />}
            {t('confirm.submit')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
