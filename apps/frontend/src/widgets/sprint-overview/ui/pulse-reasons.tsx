import type { PulseReason } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatAverage } from '@/shared/lib/format-average';
import { Badge } from '@/shared/ui/badge';

interface PulseReasonsProps {
  reasons: PulseReason[];
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
}

/** Why the score is lower than 100, in the order of the server. */
export function PulseReasons({ reasons, issueHref }: PulseReasonsProps) {
  const { t } = useTranslation('pulse');
  if (reasons.length === 0) return <p className="border-t pt-3">{t('reasons.none')}</p>;
  return (
    <ul aria-label={t('reasons.label')} className="divide-y border-t">
      {reasons.map((reason) => (
        <PulseReasonItem key={reason.kind} reason={reason} issueHref={issueHref} />
      ))}
    </ul>
  );
}

const toPercent = (share: number) => Math.round(share * 100);

function PulseReasonItem({
  reason,
  issueHref,
}: {
  reason: PulseReason;
  issueHref: PulseReasonsProps['issueHref'];
}) {
  const { t, i18n } = useTranslation('pulse');
  // Low participation lowers the same component as low confidence, but asks for another action.
  const component = reason.kind === 'participation' ? 'confidence' : reason.kind;

  const text = () => {
    switch (reason.kind) {
      case 'pace':
        return reason.unit === 'points'
          ? t('reasons.pace.points', { percent: toPercent(reason.lag), size: reason.size })
          : t('reasons.pace.issues', { percent: toPercent(reason.lag), count: reason.size });
      case 'scope': {
        // A part with nothing in it is not named.
        const changes = (['added', 'removed'] as const)
          .filter((change) => reason[change].size > 0)
          .map((change) => {
            const { size, share } = reason[change];
            const percent = toPercent(share);
            return reason.unit === 'points'
              ? t(`reasons.scope.${change}.points`, { size, percent })
              : t(`reasons.scope.${change}.issues`, { count: size, percent });
          });
        return t('reasons.scope.summary', { changes: changes.join(', ') });
      }
      case 'flow':
        return t('reasons.flow', { count: reason.issues.length, days: reason.quietDays });
      case 'wip':
        return t('reasons.wip', { count: reason.people, limit: reason.limit });
      case 'confidence':
        return t('reasons.confidence', {
          average: formatAverage(reason.average, i18n.language),
        });
      case 'participation':
        return t('reasons.participation', {
          count: reason.days,
          authors: reason.authors,
          participants: reason.participants,
        });
    }
  };

  return (
    <li className="flex flex-col gap-1 py-3 last:pb-0">
      <p className="font-medium">{t(`component.${component}.name`)}</p>
      <p>{text()}</p>
      <p className="text-sm text-muted-foreground">
        {reason.kind === 'participation'
          ? t('reasons.participationHint')
          : t(`component.${component}.hint`)}
      </p>
      {reason.kind === 'flow' && (
        <ul className="flex flex-col gap-1">
          {reason.issues.map((issue) => (
            <li key={issue.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link
                to={issueHref(issue.key)}
                className="min-w-0 rounded-sm font-medium wrap-anywhere underline underline-offset-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {`${issue.key} ${issue.title}`}
              </Link>
              <Badge variant="outline">{t(`reasons.state.${issue.state}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
