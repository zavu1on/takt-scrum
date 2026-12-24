import { Loader2, LogOut } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { notificationKeys } from '@/entities/notification';
import { organizationKeys } from '@/entities/organization';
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
import { useLeaveOrganization } from '../api/use-leave-organization';

/** The «Покинуть организацию» button. After the confirmation the user goes to `/`, which opens another organization. */
export function LeaveOrganizationButton({
  organization,
}: {
  organization: { id: string; name: string };
}) {
  const { t } = useTranslation('organizations');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const leave = useLeaveOrganization(organization.id);

  async function onLeave() {
    try {
      await leave.mutateAsync();
    } catch {
      toast.error(t('settings.danger.leaveFailed'));
      setOpen(false);
      return;
    }
    await navigate('/');
    queryClient.removeQueries({ queryKey: organizationKeys.detail(organization.id) });
    // The server has deleted them, so a user who comes back must not see the old badge.
    queryClient.removeQueries({ queryKey: notificationKeys.list(organization.id) });
    await queryClient.invalidateQueries({ queryKey: organizationKeys.list() });
  }

  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        <LogOut data-icon="inline-start" />
        {t('settings.danger.leave')}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !leave.isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.danger.leaveTitle', { name: organization.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('settings.danger.leaveDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leave.isPending}>
              {t('settings.danger.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={leave.isPending}
              onClick={(event) => {
                // The dialog stays open until the request ends, so the button can show the pending state.
                event.preventDefault();
                void onLeave();
              }}
            >
              {leave.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
              {t('settings.danger.leaveConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
