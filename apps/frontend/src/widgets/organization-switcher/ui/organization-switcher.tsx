import type { IncomingInvitationsResponse } from '@takt/contracts';
import { Check, ChevronsUpDown, Loader2, Plus } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useIncomingInvitations } from '@/entities/invitation';
import {
  OrganizationLogo,
  useCurrentOrganization,
  useOrganizations,
} from '@/entities/organization';
import { useAcceptInvitation, useDeclineInvitation } from '@/features/respond-to-invitation';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

function InvitationRow({
  invitation,
  onAccepted,
}: {
  invitation: IncomingInvitationsResponse[number];
  onAccepted: (slug: string) => void;
}) {
  const { t } = useTranslation('invitations');
  const { t: tOrganizations } = useTranslation('organizations');
  const onError = () => toast.error(t('failed'));
  const accept = useAcceptInvitation({
    onSuccess: (joined) => onAccepted(joined.slug),
    onError,
  });
  const decline = useDeclineInvitation({ onError });
  const busy = accept.isPending || decline.isPending;
  const { organization } = invitation;

  return (
    <div className="flex flex-col gap-1 px-1.5 py-1.5">
      <div className="flex items-center gap-2">
        <OrganizationLogo organization={organization} decorative className="size-6 text-[10px]" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{organization.name}</span>
          <span className="text-xs text-muted-foreground">
            {t('details', {
              role: tOrganizations(`roles.${invitation.role}`),
              name: invitation.invitedByName,
            })}
          </span>
        </div>
      </div>
      <div className="flex gap-1">
        <DropdownMenuItem
          disabled={busy}
          // The menu stays open until the reply arrives.
          onSelect={(event) => {
            event.preventDefault();
            accept.mutate(invitation.id);
          }}
          className="flex-1 justify-center border border-border font-medium"
        >
          {accept.isPending && <Loader2 className="animate-spin" />}
          {t('accept')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={busy}
          onSelect={(event) => {
            event.preventDefault();
            decline.mutate(invitation.id);
          }}
          className="flex-1 justify-center text-muted-foreground"
        >
          {decline.isPending && <Loader2 className="animate-spin" />}
          {t('decline')}
        </DropdownMenuItem>
      </div>
    </div>
  );
}

interface OrganizationSwitcherProps {
  /** Whether the menu is open. The layout holds it, so a hotkey can open the menu too. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The sidebar switcher: the current organization, the other ones, incoming invitations and «Создать организацию». */
export function OrganizationSwitcher({ open, onOpenChange }: OrganizationSwitcherProps) {
  const { t } = useTranslation('organizations');
  const { t: tInvitations } = useTranslation('invitations');
  const navigate = useNavigate();
  const invitationsLabelId = useId();
  const { organization: current } = useCurrentOrganization();
  const { data: organizations = [] } = useOrganizations();
  const { data: invitations = [] } = useIncomingInvitations();

  if (!current) return null;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-11 w-full justify-start gap-2 px-2">
          <OrganizationLogo organization={current} decorative className="size-6 text-[10px]" />
          <span className="min-w-0 flex-1 truncate text-left font-medium">{current.name}</span>
          {invitations.length > 0 && <Badge>{invitations.length}</Badge>}
          <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-72"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('switcher.title')}</DropdownMenuLabel>
          {organizations.map((organization) => {
            const isCurrent = organization.id === current.id;
            return (
              <DropdownMenuItem key={organization.id} asChild>
                <Link to={`/o/${organization.slug}`} aria-current={isCurrent ? 'true' : undefined}>
                  <OrganizationLogo
                    organization={organization}
                    decorative
                    className="size-6 text-[10px]"
                  />
                  <span className="min-w-0 flex-1 truncate">{organization.name}</span>
                  {isCurrent && <Check aria-hidden="true" />}
                </Link>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        {invitations.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup aria-labelledby={invitationsLabelId}>
              <DropdownMenuLabel id={invitationsLabelId}>{tInvitations('title')}</DropdownMenuLabel>
              {invitations.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  invitation={invitation}
                  onAccepted={(slug) => {
                    onOpenChange(false);
                    void navigate(`/o/${slug}`);
                  }}
                />
              ))}
            </DropdownMenuGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/onboarding/new">
            <Plus />
            {t('switcher.create')}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
