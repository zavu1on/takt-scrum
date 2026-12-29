import type { SprintReplayResponse } from '@takt/contracts';
import { Ban } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IssueAgingBadge } from '@/entities/issue';
import { Badge } from '@/shared/ui/badge';
import { ReplayIssueList } from './replay-issue-list';

/** The lists of the issues that stood in the sprint: without a status change and blocked. */
export function ReplayStuckIssues({ stalled, blocked }: SprintReplayResponse) {
  const { t } = useTranslation('retro');
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ReplayIssueList
        title={t('replay.stalled.title')}
        caption={t('replay.stalled.caption')}
        emptyText={t('replay.stalled.empty', { count: stalled.quietDays })}
        total={stalled.total}
        issues={stalled.issues.map((issue) => ({
          ...issue,
          mark: <IssueAgingBadge aging={issue.aging} />,
        }))}
      />
      <ReplayIssueList
        title={t('replay.blocked.title')}
        caption={t('replay.blocked.caption')}
        emptyText={t('replay.blocked.empty')}
        total={blocked.total}
        issues={blocked.issues.map((issue) => ({
          ...issue,
          mark: (
            <Badge variant="destructive">
              <Ban aria-hidden="true" />
              {t('replay.blocked.days', { days: issue.days })}
            </Badge>
          ),
        }))}
      />
    </div>
  );
}
