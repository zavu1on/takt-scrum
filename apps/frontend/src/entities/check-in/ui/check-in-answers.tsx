import type { CheckIn } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CONFIDENCE_EMOJI } from '../model/confidence';

interface CheckInAnswersProps {
  checkIn: CheckIn;
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
}

/** The answers of one check-in, with links to the issues that it names. */
export function CheckInAnswers({ checkIn, issueHref }: CheckInAnswersProps) {
  const { t } = useTranslation('checkIns');
  const answers = [
    { label: t('fields.done'), text: checkIn.doneText },
    { label: t('fields.plan'), text: checkIn.planText },
    {
      label: t('fields.blockers'),
      text: checkIn.blockersText ?? t('answers.noBlockers'),
      issues: checkIn.linkedIssues,
    },
    {
      label: t('confidence.label'),
      text: `${CONFIDENCE_EMOJI[checkIn.confidence]} ${t('confidence.value', { value: checkIn.confidence })}`,
    },
  ];
  return (
    <dl className="flex flex-col gap-3">
      {answers.map(({ label, text, issues = [] }) => (
        <div key={label} className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="wrap-anywhere whitespace-pre-wrap">{text}</dd>
          {issues.map((issue) => (
            <dd key={issue.id} className="wrap-anywhere">
              <Link
                to={issueHref(issue.key)}
                className="rounded-sm underline underline-offset-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >{`${issue.key} ${issue.title}`}</Link>
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}
