import type { MemberResponse } from '@takt/contracts';
import { Loader2, UserMinus } from 'lucide-react';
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
import { useRemoveMember } from '../api/use-remove-member';

/** The «Удалить из организации» action of a member. It asks for a confirmation first. */
export function RemoveMemberButton({
  organizationId,
  member,
}: {
  organizationId: string;
  member: Pick<MemberResponse, 'membershipId' | 'name'>;
}) {
  const { t } = useTranslation('organizations');
  const [open, setOpen] = useState(false);
  const remove = useRemoveMember(organizationId);

  async function onRemove() {
    try {
      await remove.mutateAsync(member.membershipId);
      toast.success(t('settings.members.removed'));
    } catch {
      toast.error(t('settings.members.removeFailed'));
    }
    setOpen(false);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('settings.members.removeOf', { name: member.name })}
        title={t('settings.members.remove')}
        onClick={() => setOpen(true)}
      >
        <UserMinus />
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.members.removeTitle', { name: member.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.members.removeDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('settings.members.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                // The dialog stays open until the request ends, so the button can show the pending state.
                event.preventDefault();
                void onRemove();
              }}
            >
              {remove.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
              {t('settings.members.removeConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
