import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { completionPercent } from '../model/sprint-completion';

interface SprintCompletionLineProps {
  committed: number;
  completed: number;
  className?: string;
}

/** The result of a sprint: the commitment, the completed points and their share. */
export function SprintCompletionLine({
  committed,
  completed,
  className,
}: SprintCompletionLineProps) {
  const { t } = useTranslation('sprints');
  const percent = completionPercent(completed, committed);
  return (
    <p className={cn('font-medium', className)}>
      {t('completionLine.summary', {
        committed,
        completed,
        percent:
          percent === null
            ? t('completionLine.noPercent')
            : t('completionLine.percent', { value: percent }),
      })}
    </p>
  );
}
