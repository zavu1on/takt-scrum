import type { SprintReport } from '@takt/contracts';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Expandable } from '@/shared/ui/expandable';

type ReportIssue = SprintReport['issues'][number];

interface SprintReportRowProps {
  /** The number as one line of text: its name, the count of issues and the points. */
  label: string;
  issues: ReportIssue[];
  /** What the list says about an issue: its estimate and, in some rows, how it ended. */
  details: (issue: ReportIssue) => string[];
}

/** One number of the report: a row that opens and closes the list of its issues. */
export function SprintReportRow({ label, issues, details }: SprintReportRowProps) {
  const [expanded, setExpanded] = useState(false);
  const buttonId = useId();
  const listId = useId();
  // A number without issues is plain text, not a disabled button, so Tab skips it.
  if (issues.length === 0) return <li className="py-2 text-sm">{label}</li>;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <li>
      <button
        type="button"
        id={buttonId}
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center justify-between gap-2 rounded-sm py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="min-w-0">{label}</span>
        <Chevron aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <Expandable id={listId} open={expanded}>
        {/* The padding keeps the focus ring of the links inside the clipped box. */}
        <ul aria-labelledby={buttonId} className="flex flex-col gap-2 px-1 pt-1 pb-3">
          {issues.map((issue) => (
            <ReportIssueItem key={issue.key} issue={issue} details={details(issue)} />
          ))}
        </ul>
      </Expandable>
    </li>
  );
}

function ReportIssueItem({ issue, details }: { issue: ReportIssue; details: string[] }) {
  const { t } = useTranslation('sprints');
  return (
    <li className="flex flex-col gap-0.5 text-sm">
      <p className="flex gap-2">
        {issue.deleted ? (
          <span className="shrink-0 font-medium">{issue.key}</span>
        ) : (
          <Link
            // The card opens over the backlog, because the issue may have left the board.
            to={`../issues/${encodeURIComponent(issue.key)}`}
            className="shrink-0 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {issue.key}
          </Link>
        )}
        <span className="min-w-0 wrap-anywhere">{issue.title}</span>
      </p>
      <p className="flex flex-wrap gap-x-2 text-muted-foreground">
        {details.map((detail) => (
          <span key={detail}>{detail}</span>
        ))}
        {issue.deleted && <span>{t('report.deleted')}</span>}
      </p>
    </li>
  );
}
