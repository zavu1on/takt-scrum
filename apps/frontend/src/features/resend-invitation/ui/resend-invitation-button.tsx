import type { SentInvitationResponse } from '@takt/contracts';
import { Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';
import { useResendInvitation } from '../api/use-resend-invitation';

/** The «Отправить повторно» action of a pending or expired invitation. */
export function ResendInvitationButton({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: Pick<SentInvitationResponse, 'id' | 'email'>;
}) {
  const { t } = useTranslation('invitations');
  const resend = useResendInvitation(organizationId);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={t('resendOf', { email: invitation.email })}
      title={t('resend')}
      disabled={resend.isPending}
      onClick={() =>
        resend.mutate(invitation.id, {
          onSuccess: () => toast.success(t('resent')),
          onError: () => toast.error(t('resendFailed')),
        })
      }
    >
      {resend.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
    </Button>
  );
}
