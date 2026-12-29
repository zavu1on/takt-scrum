import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

interface ReplayIssue {
  key: string;
  title: string;
  deleted: boolean;
  /** The number of days with its icon. */
  mark: ReactNode;
}

interface ReplayIssueListProps {
  title: string;
  /** Says which days are counted. */
  caption: string;
  issues: ReplayIssue[];
  /** All issues that fit the list, not only the shown ones. */
  total: number;
  emptyText: string;
}

/** One list of stuck issues of the sprint, from the longest one. */
export function ReplayIssueList({
  title,
  caption,
  issues,
  total,
  emptyText,
}: ReplayIssueListProps) {
  const { t } = useTranslation('retro');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-col gap-1">
        <h4 id={headingId} className="font-medium">
          {title}
        </h4>
        <p className="text-sm text-muted-foreground">{caption}</p>
      </div>
      {issues.length === 0 ? (
        <p>{emptyText}</p>
      ) : (
        <ul className="divide-y">
          {issues.map((issue) => (
            <li key={issue.key} className="flex items-start gap-3 py-2">
              <p className="flex min-w-0 flex-1 gap-2">
                {issue.deleted ? (
                  <span className="shrink-0 font-medium">{issue.key}</span>
                ) : (
                  <Link
                    to={`../issues/${encodeURIComponent(issue.key)}`}
                    className="shrink-0 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {issue.key}
                  </Link>
                )}
                <span className="min-w-0 wrap-anywhere">{issue.title}</span>
              </p>
              {issue.mark}
            </li>
          ))}
        </ul>
      )}
      {total > issues.length && (
        <p className="text-sm text-muted-foreground">
          {t('replay.shown', { shown: issues.length, total })}
        </p>
      )}
    </section>
  );
}
