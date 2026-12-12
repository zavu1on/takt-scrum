import type { SentInvitationResponse } from '@takt/contracts';
import { Link2, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';
import { useCopyInvitationLink } from '../api/use-copy-invitation-link';

/** The «Скопировать ссылку» action of a pending invitation. */
export function CopyInvitationLinkButton({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: Pick<SentInvitationResponse, 'id' | 'email'>;
}) {
  const { t } = useTranslation('invitations');
  const copy = useCopyInvitationLink(organizationId);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={t('copyLinkOf', { email: invitation.email })}
      title={t('copyLink')}
      disabled={copy.isPending}
      onClick={() =>
        copy.mutate(invitation.id, {
          onSuccess: () => toast.success(t('linkCopied')),
          onError: () => toast.error(t('linkFailed')),
        })
      }
    >
      {copy.isPending ? <Loader2 className="animate-spin" /> : <Link2 />}
    </Button>
  );
}
