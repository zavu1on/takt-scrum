import { useTranslation } from 'react-i18next';
import type { SprintScope } from '../model/sprint-scope';

interface SprintScopeLineProps {
  scope: SprintScope;
  className?: string;
}

/** The commitment of a sprint, its scope now and the signed difference, if there is one. */
export function SprintScopeLine({ scope, className }: SprintScopeLineProps) {
  const { t } = useTranslation('sprints');
  return (
    <p className={className}>
      {t('section.scope', { committed: scope.committed, current: scope.current })}
      {scope.delta !== 0 &&
        ` ${t('section.scopeDelta', {
          delta: `${scope.delta > 0 ? '+' : '\u2212'}${Math.abs(scope.delta)}`,
        })}`}
    </p>
  );
}
