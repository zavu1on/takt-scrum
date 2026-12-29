import type { SprintScopeChange } from '@takt/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScopeChangeItem } from '@/entities/sprint';
import { Button } from '@/shared/ui/button';

const FIRST_SHOWN = 5;

/** The scope log of the sprint: its first entries and a button that opens the rest. */
export function ReplayScopeChanges({ changes }: { changes: SprintScopeChange[] }) {
  const { t } = useTranslation(['retro', 'sprints']);
  const [showsAll, setShowsAll] = useState(false);
  const headingId = useId();
  const shown = showsAll ? changes : changes.slice(0, FIRST_SHOWN);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h4 id={headingId} className="font-medium">
        {t('sprints:overview.scope.title')}
      </h4>
      {changes.length === 0 ? (
        <p>{t('sprints:overview.scope.empty')}</p>
      ) : (
        <ul className="divide-y">
          {shown.map((change) => (
            <ScopeChangeItem key={change.id} change={change} />
          ))}
        </ul>
      )}
      {changes.length > FIRST_SHOWN && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setShowsAll((value) => !value)}
        >
          {showsAll
            ? t('replay.showFirst', { number: FIRST_SHOWN })
            : t('replay.showAll', { total: changes.length })}
        </Button>
      )}
    </section>
  );
}
