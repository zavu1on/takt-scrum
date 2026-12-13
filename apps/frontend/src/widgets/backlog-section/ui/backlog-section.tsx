import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { QuickIssueInput, useNewIssueHotkey } from '@/features/create-issue';
import { BacklogIssueRow, backlogQuery, sectionTotals } from '@/entities/issue';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

const SKELETON_ROWS = 5;

interface BacklogSectionProps {
  organizationId: string;
  projectKey: string;
  /** Whether the user has `edit_issues` in the project. */
  canCreate: boolean;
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
export function BacklogSection({ organizationId, projectKey, canCreate }: BacklogSectionProps) {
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
  const totals = sectionTotals(issues ?? []);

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
    return (
      <ol aria-label={t('listLabel')} className="rounded-lg border bg-card">
        {issues.map((issue) => (
          <BacklogIssueRow key={issue.id} issue={issue} />
        ))}
      </ol>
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
            {t('totals', { count: totals.count, points: totals.storyPoints })}
          </p>
        )}
      </div>
      {renderBody()}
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
