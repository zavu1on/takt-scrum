import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { QuickIssueInput } from '@/features/create-issue';
import { backlogQuery, sectionTotals } from '@/entities/issue';
import {
  emptyBacklogFilter,
  matchesBacklogFilter,
  useResolvedBacklogFilter,
} from '@/features/filter-issues';
import { SectionIssueList } from '@/features/rank-issue';
import { useHotkey, useHotkeysSetting } from '@/shared/lib/hotkeys';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { Skeleton } from '@/shared/ui/skeleton';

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
  /**
   * Opens the field of a new issue each time the number grows, like after `N` was pressed on another
   * page of the project.
   */
  newIssueRequest?: number;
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
  newIssueRequest = 0,
}: BacklogSectionProps) {
  const { t } = useTranslation('backlog');
  const headingId = useId();
  const [isCreating, setCreating] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const { enabled: hotkeysEnabled } = useHotkeysSetting();

  // An open field only takes the focus back, a closed one mounts focused.
  function openField() {
    if (fieldRef.current) fieldRef.current.focus();
    else setCreating(true);
  }

  const openRequested = useEffectEvent(openField);
  useEffect(() => {
    if (newIssueRequest > 0) openRequested();
  }, [newIssueRequest]);

  useHotkey(
    'n',
    openField,
    // The field would open behind the card of an issue.
    { enabled: canCreate && !openIssueKey },
  );
  const { data, isPending, isError, isRefetching, refetch } = useQuery(
    backlogQuery(organizationId, projectKey),
  );
  const issues = data?.sections.find((section) => section.kind === 'backlog')?.issues;
  const {
    filter,
    setFilter,
    isActive: filtered,
  } = useResolvedBacklogFilter(organizationId, projectKey);
  const visible = useMemo(
    () => (issues ?? []).filter((issue) => matchesBacklogFilter(issue, filter)),
    [issues, filter],
  );
  const totals = sectionTotals(visible);
  function renderEmpty() {
    return (
      <p className="px-3 py-6 text-center text-muted-foreground">
        {canCreate && hotkeysEnabled ? (
          <Trans t={t} i18nKey="empty.withCreate" components={{ kbd: <Kbd /> }} />
        ) : (
          t('empty.readOnly')
        )}
      </p>
    );
  }
  function renderNoMatch() {
    return (
      <div className="flex flex-col items-center gap-2 px-3 py-6 text-center text-muted-foreground">
        <p>{t('filters.noMatch')}</p>
        <Button variant="outline" size="sm" onClick={() => setFilter(emptyBacklogFilter())}>
          {t('filters.reset')}
        </Button>
      </div>
    );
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
    return (
      <SectionIssueList
        sprintId={null}
        sectionName={t('title')}
        label={t('listLabel')}
        issues={visible}
        empty={issues.length === 0 ? renderEmpty() : renderNoMatch()}
        matches={(issue) => matchesBacklogFilter(issue, filter)}
        canRank={canRank}
        backlog={data}
        openIssueKey={openIssueKey}
        onOpenIssue={onOpenIssue}
        focusIssueKey={focusIssueKey}
        focusList={focusList}
      />
    );
  }

  return (
    // The loaded section is a new element. A kept one would be pushed down by the sprint sections
    // that appear above it, and the browser would count that as a layout shift.
    <section
      key={isPending ? 'loading' : 'ready'}
      aria-labelledby={headingId}
      aria-busy={isPending}
      className="flex flex-col gap-3"
    >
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
      {renderBody()}
      {/* A field opened by `N` during loading shows up once the issues have come. */}
      {canCreate &&
        !isPending &&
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
