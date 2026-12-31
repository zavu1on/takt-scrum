import type { IssueBlocker } from '@takt/contracts';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

interface IssueBlockerBannerProps {
  blocker: IssueBlocker;
  /** The buttons «Изменить» and «Снять блокировку». The caller passes them to users with `edit_issues`. */
  actions?: ReactNode;
}

/** The banner under the title of a blocked issue: the reason and the link to the blocking issue. */
export function IssueBlockerBanner({ blocker, actions }: IssueBlockerBannerProps) {
  const { t } = useTranslation('issue');
  const titleId = useId();
  const { blockingIssue } = blocker;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm"
    >
      <h3 id={titleId} className="font-medium text-destructive">
        {t('blocker.title')}
      </h3>
      <p className="break-words whitespace-pre-wrap">{blocker.reason}</p>
      {blockingIssue && (
        <Link
          to={`../issues/${encodeURIComponent(blockingIssue.key)}`}
          className="w-fit font-medium underline underline-offset-4"
        >
          {t('blocker.blockedBy', { key: blockingIssue.key, title: blockingIssue.title })}
        </Link>
      )}
      {actions}
    </section>
  );
}
