import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IssueComment } from '@/entities/comment';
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
import { Button } from '@/shared/ui/button';
import { useDeleteCommentMutation } from '../api/use-delete-comment-mutation';

interface CommentActionsProps {
  comment: Pick<IssueComment, 'id'>;
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  /** Opens the editor of the comment. */
  onEdit: () => void;
}

/** «Изменить» and «Удалить» of an own comment. The caller shows them only to the author. */
export function CommentActions({
  comment,
  organizationId,
  projectKey,
  issueKey,
  onEdit,
}: CommentActionsProps) {
  const { t } = useTranslation('issue');
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteCommentMutation(organizationId, projectKey, issueKey, comment.id);

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
        <Pencil aria-hidden />
        {t('comments.edit')}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 aria-hidden />
        {t('comments.delete')}
      </Button>
      <AlertDialog
        open={confirming}
        onOpenChange={(next) => !remove.isPending && setConfirming(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('comments.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('comments.deleteDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('comments.deleteCancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                // The dialog stays open until the request ends, so the button can show the pending state.
                event.preventDefault();
                remove.mutate(undefined, { onSettled: () => setConfirming(false) });
              }}
            >
              {remove.isPending ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : null}
              {t('comments.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
