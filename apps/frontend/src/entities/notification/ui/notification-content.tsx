import type { Notification } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/shared/lib/format-date';

/** What happened, to which issue or sprint and when. `id` lets a control of the row point to the text. */
export function NotificationContent({
  notification,
  id,
}: {
  notification: Notification;
  id?: string;
}) {
  const { t, i18n } = useTranslation('notifications');
  const { t: tIssue } = useTranslation('issue');
  const authorName = (actor: { name: string } | null) => actor?.name ?? tIssue('deletedUser');
  const [subjectKey, subjectName] =
    notification.type === 'sprint_arrhythmia'
      ? [notification.sprint.projectKey, notification.sprint.name]
      : [notification.issue.key, notification.issue.title];

  const text = () => {
    switch (notification.type) {
      case 'issue_assigned':
        return t('events.assigned', { name: authorName(notification.actor) });
      case 'comment_mention':
        return t('events.mentioned', { name: authorName(notification.actor) });
      case 'issue_commented':
        return t('events.commented', { name: authorName(notification.actor) });
      case 'issue_status_changed':
        return t('events.statusChanged', {
          name: authorName(notification.actor),
          from: tIssue(`status.${notification.from}`),
          to: tIssue(`status.${notification.to}`),
        });
      case 'sprint_arrhythmia':
        return t('events.sprintArrhythmia', { score: notification.score });
    }
  };

  return (
    <span id={id} className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
      <span className={notification.readAt === null ? 'font-medium' : undefined}>{text()}</span>
      <span className="text-muted-foreground">
        <span className="font-medium">{subjectKey}</span> <span>{subjectName}</span>
      </span>
      <time dateTime={notification.createdAt} className="text-xs text-muted-foreground">
        {formatDateTime(notification.createdAt, i18n.language)}
      </time>
      {notification.readAt === null && (
        <span className="absolute top-3.5 left-0.5">
          <span aria-hidden="true" className="block size-2 rounded-full bg-primary" />
          <span className="sr-only">{t('unread')}</span>
        </span>
      )}
    </span>
  );
}
