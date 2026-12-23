import type { BoardIssue } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { IssueStatusIcon } from '@/entities/issue';

/** The issues that the completion moves out of the sprint. */
export function OpenIssueList({ issues }: { issues: BoardIssue[] }) {
  const { t } = useTranslation(['sprints', 'issue']);
  const headingId = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={headingId} className="font-medium">
        {t('complete.openCount', { number: issues.length })}
      </h3>
      <ul
        aria-labelledby={headingId}
        className="flex max-h-56 flex-col divide-y overflow-y-auto rounded-lg border"
      >
        {issues.map((issue) => (
          <li key={issue.id} className="flex flex-col gap-1 px-3 py-2">
            <span className="wrap-anywhere">
              <span className="font-medium text-muted-foreground">{issue.key}</span> {issue.title}
            </span>
            <span className="flex items-center justify-between gap-3 text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <IssueStatusIcon status={issue.status} />
                {t(`issue:status.${issue.status}`)}
              </span>
              <span>
                {issue.storyPoints === null
                  ? t('complete.noEstimate')
                  : t('complete.points', { points: issue.storyPoints })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
