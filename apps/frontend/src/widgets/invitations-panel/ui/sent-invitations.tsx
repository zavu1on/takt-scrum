import type { SentInvitationResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { InvitationStatusBadge } from '@/entities/invitation';
import { RoleBadge } from '@/entities/organization';
import { CopyInvitationLinkButton } from '@/features/copy-invitation-link';
import { ResendInvitationButton } from '@/features/resend-invitation';
import { RevokeInvitationButton } from '@/features/revoke-invitation';
import { formatDate } from '@/shared/lib/format-date';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import { Card, CardContent } from '@/shared/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

function InvitationActions({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: SentInvitationResponse;
}) {
  if (invitation.status !== 'pending' && invitation.status !== 'expired') return null;
  return (
    <div className="flex items-center justify-end gap-0.5">
      {invitation.status === 'pending' && (
        <CopyInvitationLinkButton organizationId={organizationId} invitation={invitation} />
      )}
      <ResendInvitationButton organizationId={organizationId} invitation={invitation} />
      {invitation.status === 'pending' && (
        <RevokeInvitationButton organizationId={organizationId} invitation={invitation} />
      )}
    </div>
  );
}

/** The sent invitations as a table, or as cards below 1024px. */
export function SentInvitations({
  organizationId,
  invitations,
}: {
  organizationId: string;
  invitations: SentInvitationResponse[];
}) {
  const { t, i18n } = useTranslation('invitations');
  // Six columns need the width of a desktop settings column.
  const isWide = useMediaQuery('(min-width: 1024px)');

  if (!isWide) {
    return (
      <ul aria-label={t('tableLabel')} className="flex flex-col gap-3">
        {invitations.map((invitation) => (
          <li key={invitation.id}>
            <Card size="sm">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium">{invitation.email}</span>
                  <InvitationStatusBadge status={invitation.status} />
                </div>
                <div className="flex items-center gap-2">
                  <RoleBadge role={invitation.role} />
                  <span className="text-sm text-muted-foreground">
                    {t('expiresOn', { date: formatDate(invitation.expiresAt, i18n.language) })}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {t('invitedBy', { name: invitation.invitedByName })}
                </p>
                <InvitationActions organizationId={organizationId} invitation={invitation} />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table aria-label={t('tableLabel')}>
      <TableHeader>
        <TableRow>
          <TableHead>{t('columns.email')}</TableHead>
          <TableHead>{t('columns.role')}</TableHead>
          <TableHead>{t('columns.status')}</TableHead>
          <TableHead>{t('columns.invitedBy')}</TableHead>
          <TableHead>{t('columns.expires')}</TableHead>
          <TableHead>
            <span className="sr-only">{t('columns.actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id}>
            <TableCell className="max-w-48 truncate font-medium">{invitation.email}</TableCell>
            <TableCell>
              <RoleBadge role={invitation.role} />
            </TableCell>
            <TableCell>
              <InvitationStatusBadge status={invitation.status} />
            </TableCell>
            <TableCell className="max-w-32 truncate text-muted-foreground">
              {invitation.invitedByName}
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">
              {formatDate(invitation.expiresAt, i18n.language)}
            </TableCell>
            <TableCell>
              <InvitationActions organizationId={organizationId} invitation={invitation} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
