import type { InvitationStatus } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';

const VARIANTS = {
  pending: 'secondary',
  accepted: 'default',
  declined: 'outline',
  revoked: 'outline',
  expired: 'destructive',
} as const satisfies Record<InvitationStatus, string>;

/** The status of a sent invitation. */
export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const { t } = useTranslation('invitations');
  return <Badge variant={VARIANTS[status]}>{t(`status.${status}`)}</Badge>;
}
