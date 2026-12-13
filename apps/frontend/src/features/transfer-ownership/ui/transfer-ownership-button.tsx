import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { membersQuery } from '@/entities/member';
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
import { Field, FieldDescription, FieldLabel } from '@/shared/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { useTransferOwnership } from '../api/use-transfer-ownership';

/** The «Передать владение» button. The dialog offers the active members and asks to confirm the choice. */
export function TransferOwnershipButton({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation('organizations');
  const [open, setOpen] = useState(false);
  const [membershipId, setMembershipId] = useState('');
  const transfer = useTransferOwnership(organizationId);
  const { data: members } = useQuery({ ...membersQuery(organizationId), enabled: open });
  const candidates = members?.filter((member) => member.role !== 'owner') ?? [];

  function onOpenChange(next: boolean) {
    if (transfer.isPending) return;
    setOpen(next);
    if (!next) setMembershipId('');
  }

  async function onTransfer() {
    try {
      await transfer.mutateAsync(membershipId);
      toast.success(t('settings.danger.transferred'));
      onOpenChange(false);
    } catch {
      toast.error(t('settings.danger.transferFailed'));
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('settings.danger.transfer')}
      </Button>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.danger.transferTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.danger.transferDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field>
            <FieldLabel htmlFor="transfer-ownership-target">
              {t('settings.danger.transferTarget')}
            </FieldLabel>
            <Select value={membershipId} onValueChange={setMembershipId}>
              <SelectTrigger id="transfer-ownership-target" className="w-full">
                <SelectValue placeholder={t('settings.danger.transferPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((member) => (
                  <SelectItem key={member.membershipId} value={member.membershipId}>
                    {member.name} ({member.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {members && candidates.length === 0 && (
              <FieldDescription>{t('settings.danger.transferNoCandidates')}</FieldDescription>
            )}
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={transfer.isPending}>
              {t('settings.danger.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!membershipId || transfer.isPending}
              onClick={(event) => {
                // The dialog stays open until the request ends, so a failure keeps the choice.
                event.preventDefault();
                void onTransfer();
              }}
            >
              {transfer.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
              {t('settings.danger.transferConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
