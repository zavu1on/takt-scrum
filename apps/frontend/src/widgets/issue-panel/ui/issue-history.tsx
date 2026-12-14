import type { IssueHistoryEntry } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { HistoryEntryView, issueHistoryQuery } from '@/entities/issue-history';
import { UserAvatar } from '@/entities/user';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

interface IssueHistoryProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
}

function ActorAvatar({ actor }: { actor: IssueHistoryEntry['actor'] }) {
  if (!actor)
    return (
      <Avatar aria-hidden>
        <AvatarFallback>?</AvatarFallback>
      </Avatar>
    );
  return (
    <UserAvatar
      decorative
      user={{ id: actor.userId, name: actor.name, avatarUrl: actor.avatarUrl }}
    />
  );
}

/** The tab «История»: who changed the issue and when, from the oldest entry. */
export function IssueHistory({ organizationId, projectKey, issueKey }: IssueHistoryProps) {
  const { t } = useTranslation('issue');
  const {
    data: entries,
    isPending,
    isRefetching,
    refetch,
  } = useQuery(issueHistoryQuery(organizationId, projectKey, issueKey));

  if (entries?.length === 0)
    return <p className="text-sm text-muted-foreground">{t('history.empty')}</p>;
  if (entries)
    return (
      <ul aria-label={t('history.list')} className="flex flex-col gap-4">
        {entries.map((entry) => (
          <li key={entry.id}>
            <HistoryEntryView entry={entry} avatar={<ActorAvatar actor={entry.actor} />} />
          </li>
        ))}
      </ul>
    );
  if (isPending)
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        {Array.from({ length: 3 }, (_, row) => (
          <Skeleton key={row} className="h-10 w-full" />
        ))}
      </div>
    );
  return (
    <Alert variant="destructive">
      <AlertTitle>{t('history.loadFailed')}</AlertTitle>
      <AlertDescription>
        <Button variant="outline" size="sm" disabled={isRefetching} onClick={() => void refetch()}>
          {t('error.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
