import type { BacklogResponse } from '@takt/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { QuickIssueInput, useNewIssueHotkey } from '@/features/create-issue';
import {
  BacklogIssueRow,
  backlogQuery,
  issueKeys,
  moveTarget,
  sectionTotals,
} from '@/entities/issue';
import { projectMembersQuery } from '@/entities/project';
import { projectLabelsQuery } from '@/entities/label';
import {
  BacklogFilterBar,
  emptyBacklogFilter,
  isBacklogFilterActive,
  knownValues,
  matchesBacklogFilter,
  useBacklogFilter,
} from '@/features/filter-backlog';
import { SortableIssueList, useRankIssueMutation } from '@/features/rank-issue';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { useRowFocus } from '../lib/use-row-focus';

const SKELETON_ROWS = 5;

interface BacklogSectionProps {
  organizationId: string;
  projectKey: string;
  /** Whether the user has `edit_issues` in the project. */
  canCreate: boolean;
  /** Whether the user has `rank_backlog` in the project. */
  canRank: boolean;
  /** The key of the issue whose card is open: its row is marked as current. */
  openIssueKey?: string;
  /** Called with the key of the row that was clicked or confirmed by `Enter`. */
  onOpenIssue?: (issueKey: string) => void;
  /** The key of a row that takes the focus once, like the issue whose card was just closed. */
  focusIssueKey?: string;
  /** Puts the focus on the first row once, like after the open issue was deleted. */
  focusList?: boolean;
}

function BacklogSkeleton() {
  return (
    <div className="flex flex-col gap-2 p-3">
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        <Skeleton key={row} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** The «Бэклог» section of a project: totals, the list of issues and the states of loading, error and emptiness. */
export function BacklogSection({
  organizationId,
  projectKey,
  canCreate,
  canRank,
  openIssueKey,
  onOpenIssue,
  focusIssueKey,
  focusList,
}: BacklogSectionProps) {
  const { t } = useTranslation('backlog');
  const headingId = useId();
  const [isCreating, setCreating] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);

  useNewIssueHotkey(() => {
    // An open field only takes the focus back, a closed one mounts focused.
    if (fieldRef.current) fieldRef.current.focus();
    else setCreating(true);
  }, canCreate);
  const { data, isPending, isError, isRefetching, refetch } = useQuery(
    backlogQuery(organizationId, projectKey),
  );
  const issues = data?.sections.find((section) => section.kind === 'backlog')?.issues;
  const { data: members } = useQuery(projectMembersQuery(organizationId, projectKey));
  const { data: labels } = useQuery(projectLabelsQuery(organizationId, projectKey));
  const [urlFilter, setFilter] = useBacklogFilter();
  const filterOptions = useMemo(() => {
    const epics = (issues ?? []).filter((issue) => issue.type === 'epic');
    const assignees = (members ?? [])
      .filter((member) => member.role !== 'viewer')
      .map(({ userId, name, avatarUrl }) => ({ userId, name, avatarUrl }));
    return { epics, assignees, labels: labels ?? [] };
  }, [issues, members, labels]);
  // An id from the address that no loaded list knows is ignored, and the address stays as it is.
  const filter = useMemo(
    () =>
      knownValues(urlFilter, {
        epicIds: issues ? filterOptions.epics.map(({ id }) => id) : undefined,
        assigneeIds: members ? filterOptions.assignees.map(({ userId }) => userId) : undefined,
        labelIds: labels?.map(({ id }) => id),
      }),
    [urlFilter, issues, members, labels, filterOptions],
  );
  const filtered = isBacklogFilterActive(filter);
  const visible = useMemo(
    () => (issues ?? []).filter((issue) => matchesBacklogFilter(issue, filter)),
    [issues, filter],
  );
  const totals = sectionTotals(visible);
  const { rowProps, focusRow } = useRowFocus(visible);
  const queryClient = useQueryClient();
  const rank = useRankIssueMutation(organizationId, projectKey);
  const [announcement, setAnnouncement] = useState('');
  // The issue that was moved by the keyboard: React can drop the focus when it moves the row.
  const movedId = useRef<string | null>(null);

  useEffect(() => {
    if (!movedId.current) return;
    const id = movedId.current;
    movedId.current = null;
    if (document.activeElement === document.body) focusRow(id);
  }, [issues]);

  const hasIssues = Boolean(issues);
  useEffect(() => {
    const target = issues?.find(({ key }) => key === focusIssueKey);
    if (target) focusRow(target.id);
    // Only a new key or the arrival of the list moves the focus, not every change of the list.
  }, [focusIssueKey, hasIssues]);

  const firstId = visible[0]?.id;
  const listFocused = useRef(false);
  useEffect(() => {
    if (!focusList) listFocused.current = false;
    else if (firstId && !listFocused.current) {
      listFocused.current = true;
      focusRow(firstId);
    }
    // The router state keeps `focusList` until the next navigation, so the focus moves only once.
  }, [focusList, firstId]);

  /** The backlog as the cache holds it now, which is newer than the render after a quick press. */
  function currentIssues() {
    return queryClient
      .getQueryData<BacklogResponse>(issueKeys.backlog(organizationId, projectKey))
      ?.sections.find((section) => section.kind === 'backlog')?.issues;
  }

  function moveByKey(event: KeyboardEvent<HTMLElement>, issueId: string) {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!event.altKey || step === 0 || event.target !== event.currentTarget) return false;
    event.preventDefault();
    const list = (currentIssues() ?? issues ?? []).filter((issue) =>
      matchesBacklogFilter(issue, filter),
    );
    const index = list.findIndex(({ id }) => id === issueId);
    const target = canRank && index >= 0 ? moveTarget(list, index, index + step) : null;
    if (!target) return true;
    movedId.current = target.issueId;
    rank.mutate(target);
    setAnnouncement(
      t('rank.moved', { key: list[index]?.key, position: index + step + 1, total: list.length }),
    );
    return true;
  }

  function renderBody() {
    if (isError && !issues) {
      return (
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={isRefetching}
              onClick={() => void refetch()}
            >
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    if (isPending || !issues) return <BacklogSkeleton />;
    if (issues.length === 0) {
      return (
        <p className="px-3 py-6 text-center text-muted-foreground">
          {canCreate ? (
            <Trans
              t={t}
              i18nKey="empty.withCreate"
              components={{
                kbd: <kbd className="rounded-sm border bg-muted px-1.5 py-0.5 font-sans text-xs" />,
              }}
            />
          ) : (
            t('empty.readOnly')
          )}
        </p>
      );
    }
    if (visible.length === 0) {
      return (
        <div className="flex flex-col items-center gap-2 px-3 py-6 text-center text-muted-foreground">
          <p>{t('filters.noMatch')}</p>
          <Button variant="outline" size="sm" onClick={() => setFilter(emptyBacklogFilter())}>
            {t('filters.reset')}
          </Button>
        </div>
      );
    }
    return (
      <SortableIssueList
        label={t('listLabel')}
        issues={visible}
        canRank={canRank}
        onMove={(move) => {
          movedId.current = move.issueId;
          rank.mutate(move);
        }}
        renderRow={(issue, row) => {
          if (row.overlay) {
            return (
              <BacklogIssueRow
                key={issue.id}
                issue={issue}
                className={row.className}
                style={row.style}
                handle={row.handle}
                aria-hidden
              />
            );
          }
          const props = rowProps(issue.id);
          return (
            <BacklogIssueRow
              key={issue.id}
              issue={issue}
              {...props}
              {...row}
              className={cn(row.className, issue.key === openIssueKey && 'bg-accent')}
              aria-current={issue.key === openIssueKey ? 'true' : undefined}
              onClick={(event) => {
                // The drag handle has its own meaning, so a click on it does not open the card.
                if ((event.target as HTMLElement).closest('button')) return;
                onOpenIssue?.(issue.key);
              }}
              ref={(node) => {
                const detach = props.ref(node);
                if (typeof row.ref === 'function') row.ref(node);
                return () => {
                  detach();
                  if (typeof row.ref === 'function') row.ref(null);
                };
              }}
              onKeyDown={(event) => {
                if (moveByKey(event, issue.id)) return;
                if (
                  event.key === 'Enter' &&
                  event.target === event.currentTarget &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  onOpenIssue?.(issue.key);
                  return;
                }
                props.onKeyDown(event);
              }}
            />
          );
        }}
      />
    );
  }

  return (
    <section aria-labelledby={headingId} aria-busy={isPending} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="font-display text-xl leading-tight font-bold">
          {t('title')}
        </h2>
        {issues && (
          <p className="text-sm text-muted-foreground">
            {filtered
              ? t('totalsFiltered', {
                  shown: totals.count,
                  count: issues.length,
                  points: totals.storyPoints,
                })
              : t('totals', { count: totals.count, points: totals.storyPoints })}
          </p>
        )}
      </div>
      {issues && <BacklogFilterBar filter={filter} onChange={setFilter} options={filterOptions} />}
      {renderBody()}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {canCreate &&
        (isCreating ? (
          <QuickIssueInput
            organizationId={organizationId}
            projectKey={projectKey}
            ref={fieldRef}
            onClose={() => {
              setCreating(false);
              // The field leaves the page, so the focus goes to the button that opens it.
              requestAnimationFrame(() => createButtonRef.current?.focus());
            }}
          />
        ) : (
          <Button
            ref={createButtonRef}
            variant="ghost"
            className="self-start"
            onClick={() => setCreating(true)}
          >
            <Plus aria-hidden />
            {t('create.button')}
          </Button>
        ))}
    </section>
  );
}
