import type { NotificationsResponse } from '@takt/contracts';
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { NotificationRow } from './notification-row';

interface NotificationListProps {
  query: UseQueryResult<NotificationsResponse>;
  organization: { id: string; slug: string };
  onOpenIssue: () => void;
}

export function NotificationList({ query, organization, onOpenIssue }: NotificationListProps) {
  const { t } = useTranslation('notifications');
  const { data, isPending, refetch } = query;

  // Loaded data goes first: a failed background refetch must not hide it.
  if (data) {
    if (data.notifications.length === 0) {
      return <p className="px-2 py-6 text-center text-muted-foreground">{t('empty')}</p>;
    }
    return (
      <ul aria-label={t('list')} className="flex flex-col gap-1">
        {data.notifications.map((notification) => (
          <NotificationRow
            key={notification.id}
            notification={notification}
            organization={organization}
            onOpen={onOpenIssue}
          />
        ))}
      </ul>
    );
  }

  if (isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-1">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex gap-2.5 py-2 pr-2 pl-4">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 px-2 py-4 text-center">
      <p role="alert">{t('loadFailed')}</p>
      <Button variant="outline" size="sm" onClick={() => void refetch()}>
        {t('retry')}
      </Button>
    </div>
  );
}
