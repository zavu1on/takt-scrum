import type { Notification } from '@takt/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useId, useRef, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { commentKeys } from '@/entities/comment';
import { issueKeys } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { NotificationContent } from '@/entities/notification';
import { pulseKeys, PulseZoneIcon } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { UserAvatar } from '@/entities/user';
import { useMarkNotificationRead } from '@/features/read-notifications';
import { Button } from '@/shared/ui/button';
import { isModifiedClick } from '../lib/is-modified-click';

interface NotificationRowProps {
  notification: Notification;
  organization: { id: string; slug: string };
  /** The user leaves for the page of the row. */
  onOpen: () => void;
}

export function NotificationRow({ notification, organization, onOpen }: NotificationRowProps) {
  const { t } = useTranslation('notifications');
  const { t: tIssue } = useTranslation('issue');
  const contentId = useId();
  const link = useRef<HTMLAnchorElement>(null);
  const { mutate: markRead } = useMarkNotificationRead(organization.id);
  const unread = notification.readAt === null;
  const queryClient = useQueryClient();

  const open = (event: MouseEvent) => {
    if (unread) markRead(notification.id);
    if (isModifiedClick(event)) return;
    // The notification says that its subject has changed, so the cached data of it is stale.
    for (const queryKey of staleKeys()) void queryClient.invalidateQueries({ queryKey });
    onOpen();
  };

  const staleKeys = () => {
    if (notification.type === 'sprint_arrhythmia') {
      const { projectKey, number } = notification.sprint;
      return [
        pulseKeys.all(organization.id),
        sprintKeys.overview(organization.id, projectKey, String(number)),
      ];
    }
    const { projectKey, key } = notification.issue;
    return [issueKeys.detail, commentKeys.list, issueHistoryKeys.list].map((keyOf) =>
      keyOf(organization.id, projectKey, key),
    );
  };

  const path =
    notification.type === 'sprint_arrhythmia'
      ? `p/${notification.sprint.projectKey}/sprints/${notification.sprint.number}`
      : `p/${notification.issue.projectKey}/issues/${notification.issue.key}`;

  const picture = () => {
    if (notification.type === 'sprint_arrhythmia') {
      return <PulseZoneIcon zone="arrhythmia" className="size-8" />;
    }
    const { actor } = notification;
    // A deleted author has no id, so the avatar gets a neutral one.
    return (
      <UserAvatar
        user={
          actor
            ? { id: actor.userId, name: actor.name, avatarUrl: actor.avatarUrl }
            : { id: '', name: tIssue('deletedUser'), avatarUrl: null }
        }
        decorative
      />
    );
  };

  return (
    <li className="relative flex items-start gap-1">
      <Link
        ref={link}
        to={`/o/${organization.slug}/${path}`}
        onClick={open}
        className="flex min-w-0 flex-1 gap-2.5 rounded-md py-2 pr-2 pl-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {picture()}
        <NotificationContent id={contentId} notification={notification} />
      </Link>
      {unread && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="mt-1.5 shrink-0"
          aria-label={t('markRead')}
          // The name stays the same in every row, so the description tells the rows apart.
          aria-describedby={contentId}
          title={t('markRead')}
          onClick={() => {
            // The button is about to go, so the focus moves to the row first.
            link.current?.focus();
            markRead(notification.id);
          }}
        >
          <Check />
        </Button>
      )}
    </li>
  );
}
