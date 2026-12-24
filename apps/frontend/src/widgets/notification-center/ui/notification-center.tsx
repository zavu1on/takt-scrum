import { useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { incomingInvitationsQuery } from '@/entities/invitation';
import { notificationsQuery } from '@/entities/notification';
import { useCurrentOrganization } from '@/entities/organization';
import { useMarkAllNotificationsRead } from '@/features/read-notifications';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { InvitationList } from './invitation-list';
import { NotificationList } from './notification-list';

function Center({ organization }: { organization: { id: string; slug: string } }) {
  const organizationId = organization.id;
  const [open, setOpen] = useState(false);
  // The opened issue takes the focus, so the closed center must not pull it back to the bell.
  const leaving = useRef(false);
  const { t } = useTranslation('notifications');
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const notifications = useQuery(notificationsQuery(organizationId));
  // Invitations have no channel of their own, so they are polled like the notifications.
  const invitations = useQuery({
    ...incomingInvitationsQuery,
    staleTime: 0,
    refetchInterval: 60_000,
  });
  const { mutate: markAllRead } = useMarkAllNotificationsRead(organizationId);
  // The newest notification of the rendered list, not of what a running read may bring.
  const newest = notifications.data?.notifications[0];
  const canReadAll = newest !== undefined && (notifications.data?.unreadCount ?? 0) > 0;
  // The page the user leaves for takes the focus.
  const leave = () => {
    leaving.current = true;
    setOpen(false);
  };
  const count = (notifications.data?.unreadCount ?? 0) + (invitations.data?.length ?? 0);
  const badge = count > 99 ? '99+' : String(count);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        leaving.current = false;
        void notifications.refetch();
        void invitations.refetch();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? t('bellCount', { value: badge }) : t('title')}
        >
          <Bell />
          {count > 0 && (
            // Starts at the middle of the button, so a wide number grows away from the bell.
            <Badge
              aria-hidden="true"
              className="absolute -top-1 left-4 h-4 min-w-4 px-1 text-[10px]"
            >
              {badge}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        onCloseAutoFocus={(event) => {
          if (leaving.current) event.preventDefault();
        }}
        aria-labelledby={titleId}
        className="max-h-(--radix-popover-content-available-height) w-[min(24rem,calc(100vw-1rem))]"
      >
        <div className="flex min-h-7 items-center justify-between gap-2 px-2">
          <h2
            ref={title}
            id={titleId}
            tabIndex={-1}
            className="-mx-1 rounded-sm px-1 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t('title')}
          </h2>
          {canReadAll && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                // The button is about to go, so the focus moves to the title first.
                title.current?.focus();
                markAllRead(newest.id);
              }}
            >
              {t('readAll')}
            </Button>
          )}
        </div>
        <div className="min-h-0 overflow-y-auto">
          {invitations.data && invitations.data.length > 0 && (
            <InvitationList invitations={invitations.data} onOpen={leave} />
          )}
          <NotificationList query={notifications} organization={organization} onOpenIssue={leave} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The bell of the header with the notification center of the current organization. */
export function NotificationCenter() {
  const { organization } = useCurrentOrganization();
  if (!organization) return null;
  return <Center key={organization.id} organization={organization} />;
}
