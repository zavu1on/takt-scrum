import type { MyIssue } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { IssuePriorityIcon, IssueStatusIcon, IssueTypeIcon, myIssuesQuery } from '@/entities/issue';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

/** How many issues the home shows before «Показать все». */
const PREVIEW_LIMIT = 10;

interface MyIssuesProps {
  organization: { id: string; slug: string };
}

function MyIssueRow({ issue, orgSlug }: { issue: MyIssue; orgSlug: string }) {
  const { t } = useTranslation(['backlog', 'issue']);
  return (
    <li className="relative flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 transition-colors duration-(--duration-micro) first:rounded-t-lg last:rounded-b-lg last:border-b-0 hover:bg-muted">
      <span className="flex shrink-0 items-center gap-2">
        <IssueTypeIcon type={issue.type} />
        <span className="text-sm text-muted-foreground max-sm:sr-only">
          {t(`backlog:types.${issue.type}`)}
        </span>
      </span>
      {/* The link covers the whole row, so its accessible name stays short. */}
      <Link
        to={`/o/${orgSlug}/p/${issue.projectKey}/issues/${issue.key}`}
        className="flex min-w-0 flex-1 basis-60 items-baseline gap-3 outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      >
        <span className="shrink-0 text-sm font-medium text-muted-foreground">{issue.key}</span>{' '}
        <span className="min-w-0 wrap-anywhere">{issue.title}</span>
      </Link>
      <span className="flex shrink-0 items-center gap-1 text-sm">
        <IssueStatusIcon status={issue.status} />
        {t(`issue:status.${issue.status}`)}
      </span>
      <IssuePriorityIcon priority={issue.priority} />
      {issue.blocker && (
        <Badge
          variant="destructive"
          title={issue.blocker.reason}
          aria-label={t('backlog:blockedLabel', { reason: issue.blocker.reason })}
        >
          {t('backlog:blocked')}
        </Badge>
      )}
      {issue.storyPoints !== null && (
        <Badge variant="secondary" aria-label={t('backlog:points', { points: issue.storyPoints })}>
          {issue.storyPoints}
        </Badge>
      )}
      {issue.activeSprint && (
        <span className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
          {issue.activeSprint.name}
        </span>
      )}
    </li>
  );
}

/** The rows of the list while it loads for the first time. */
function MyIssuesSkeleton() {
  return (
    <div className="rounded-lg border">
      {[0, 1, 2].map((row) => (
        <div key={row} className="border-b px-3 py-2 last:border-b-0">
          <Skeleton className="h-5 w-full" />
        </div>
      ))}
    </div>
  );
}

/** «Мои задачи» of the home: the open issues of the current user in the order of the server. */
export function MyIssues({ organization }: MyIssuesProps) {
  const { t } = useTranslation('organizations');
  const headingId = useId();
  const { data, isPending, isError, refetch, isRefetching } = useQuery(
    myIssuesQuery(organization.id),
  );
  const [isExpanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const issues = data?.issues ?? [];
  const hidesSome = !isExpanded && issues.length > PREVIEW_LIMIT;

  function showAll() {
    flushSync(() => setExpanded(true));
    // The button is gone now, so the focus goes to the first issue it has revealed.
    listRef.current?.querySelectorAll('a')[PREVIEW_LIMIT]?.focus();
  }
  return (
    <section aria-labelledby={headingId} aria-busy={isPending} className="flex flex-col gap-3">
      <h2 id={headingId} className="font-display text-xl leading-tight font-bold">
        {t('home.myIssues.title')}
      </h2>
      {isPending && <MyIssuesSkeleton />}
      {!data && isError && (
        <Alert variant="destructive">
          <AlertTitle>{t('home.myIssues.error')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={isRefetching}
              onClick={() => void refetch()}
            >
              {t('home.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {data?.issues.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-muted-foreground">
          {t('home.myIssues.empty')}
        </p>
      )}
      {data && data.issues.length > 0 && (
        <ul ref={listRef} className="rounded-lg border">
          {(hidesSome ? issues.slice(0, PREVIEW_LIMIT) : issues).map((issue) => (
            <MyIssueRow key={issue.id} issue={issue} orgSlug={organization.slug} />
          ))}
        </ul>
      )}
      {hidesSome && (
        <Button variant="outline" className="self-start" onClick={showAll}>
          {t('home.myIssues.showAll', { number: issues.length })}
        </Button>
      )}
    </section>
  );
}
