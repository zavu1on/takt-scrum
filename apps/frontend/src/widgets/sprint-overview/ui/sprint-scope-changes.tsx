import type { SprintOverviewResponse } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { compareSprintScope, SprintScopeLine } from '@/entities/sprint';
import { ScopeChangeItem } from './scope-change-item';

/** The section of the scope log. An active sprint also shows its scope now above the log. */
export function SprintScopeChanges({ overview }: { overview: SprintOverviewResponse }) {
  const { t } = useTranslation('sprints');
  const headingId = useId();
  const { sprint, progress } = overview;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
        {t('overview.scope.title')}
      </h3>
      {sprint.status === 'active' && progress && (
        <SprintScopeLine
          scope={compareSprintScope(sprint.committedPoints ?? 0, progress.points)}
          className="text-sm text-muted-foreground"
        />
      )}
      {overview.scopeChanges.length === 0 ? (
        <p>{t('overview.scope.empty')}</p>
      ) : (
        <ul className="divide-y">
          {overview.scopeChanges.map((change) => (
            <ScopeChangeItem key={change.id} change={change} />
          ))}
        </ul>
      )}
    </section>
  );
}
