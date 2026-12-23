import type { SprintProgress } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Progress } from '@/shared/ui/progress';

function ProgressRow({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{label}</p>
      {/* A maximum of 0 is not valid, so a sprint with nothing to count gets an empty bar. */}
      <Progress aria-label={label} value={done} max={total || 1} className="h-2" />
    </div>
  );
}

/** How much of the sprint is done, by issues and by story points. */
export function SprintProgressBars({ progress }: { progress: SprintProgress }) {
  const { t } = useTranslation('sprints');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ProgressRow
        label={t('overview.progress.issues', { done: progress.doneIssues, total: progress.issues })}
        done={progress.doneIssues}
        total={progress.issues}
      />
      <ProgressRow
        label={t('overview.progress.points', { done: progress.donePoints, total: progress.points })}
        done={progress.donePoints}
        total={progress.points}
      />
    </div>
  );
}
