import { Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { useDeleteRetroCardMutation } from '../api/use-delete-retro-card-mutation';

interface DeleteRetroCardButtonProps {
  cardId: string;
  organizationId: string;
  projectKey: string;
  /** The number as it stands in the address. */
  sprintNumber: string;
  /** Called when the card is gone. The button goes with it, so the caller moves the focus. */
  onDeleted: () => void;
}

/** «Удалить» of a card, with a confirmation. */
export function DeleteRetroCardButton({
  cardId,
  organizationId,
  projectKey,
  sprintNumber,
  onDeleted,
}: DeleteRetroCardButtonProps) {
  const { t } = useTranslation('retro');
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteRetroCardMutation(
    organizationId,
    projectKey,
    sprintNumber,
    cardId,
    onDeleted,
  );

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 aria-hidden />
        {t('card.delete')}
      </Button>
      <AlertDialog
        open={confirming}
        onOpenChange={(next) => !remove.isPending && setConfirming(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('card.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('card.deleteDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>{t('card.cancel')}</AlertDialogCancel>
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
              {t('card.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
