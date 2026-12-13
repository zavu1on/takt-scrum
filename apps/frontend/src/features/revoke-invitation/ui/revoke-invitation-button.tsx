import type { SentInvitationResponse } from '@takt/contracts';
import { Loader2, Ban } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';
import { useRevokeInvitation } from '../api/use-revoke-invitation';

/** The «Отозвать» action of a pending invitation. */
export function RevokeInvitationButton({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: Pick<SentInvitationResponse, 'id' | 'email'>;
}) {
  const { t } = useTranslation('invitations');
  const revoke = useRevokeInvitation(organizationId);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={t('revokeOf', { email: invitation.email })}
      title={t('revoke')}
      disabled={revoke.isPending}
      onClick={() =>
        revoke.mutate(invitation.id, {
          onSuccess: () => toast.success(t('revoked')),
          onError: () => toast.error(t('revokeFailed')),
        })
      }
    >
      {revoke.isPending ? <Loader2 className="animate-spin" /> : <Ban />}
    </Button>
  );
}
