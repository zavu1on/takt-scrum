import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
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
import { useRemoveAvatarMutation } from '../api/use-remove-avatar-mutation';

/** The «Удалить фото» button. The avatar is removed only after the user confirms. */
export function RemoveAvatarButton() {
  const { t } = useTranslation('profile');
  const [open, setOpen] = useState(false);
  const { mutateAsync, isPending } = useRemoveAvatarMutation();

  async function remove() {
    try {
      await mutateAsync();
      toast.success(t('avatar.removed'));
    } catch {
      toast.error(t('avatar.removeFailed'));
    } finally {
      setOpen(false);
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
        <Trash2 data-icon="inline-start" />
        {t('photo.remove')}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('avatar.removeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('avatar.removeDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t('avatar.removeCancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isPending}
              onClick={(event) => {
                // The dialog closes itself after the request, so the button can show the pending state.
                event.preventDefault();
                void remove();
              }}
            >
              {t('avatar.removeConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
