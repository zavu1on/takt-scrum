import type { IncomingInvitationsResponse } from '@takt/contracts';
import { Mail } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isModifiedClick } from '../lib/is-modified-click';

/** The incoming invitations. They are answered on the onboarding page, so each one leads there. */
export function InvitationList({
  invitations,
  onOpen,
}: {
  invitations: IncomingInvitationsResponse;
  onOpen: () => void;
}) {
  const { t } = useTranslation('notifications');
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="mb-2 border-b pb-2">
      <h3 id={titleId} className="px-2 py-1 text-xs font-medium text-muted-foreground">
        {t('invitations.title')}
      </h3>
      <ul className="flex flex-col gap-1">
        {invitations.map(({ id, organization, invitedByName }) => (
          <li key={id}>
            <Link
              to="/onboarding"
              onClick={(event) => {
                if (!isModifiedClick(event)) onOpen();
              }}
              className="flex items-start gap-2.5 rounded-md py-2 pr-2 pl-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 wrap-anywhere">
                {/* The name is empty when the inviter has deleted the account. */}
                {invitedByName
                  ? t('invitations.invite', {
                      name: invitedByName,
                      organization: organization.name,
                    })
                  : t('invitations.anonymous', { organization: organization.name })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
