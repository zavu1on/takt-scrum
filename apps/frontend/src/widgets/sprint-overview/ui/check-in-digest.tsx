import type { CheckInDigestResponse } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { checkInDigestQuery, ConfidenceTrend } from '@/entities/check-in';
import { UserAvatar } from '@/entities/user';
import { formatAverage } from '@/shared/lib/format-average';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { CheckInDigestRow } from './check-in-digest-row';

interface CheckInDigestProps {
  organizationId: string;
  projectKey: string;
  sprintId: string;
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
}

/** The section of the team digest: who has checked in today and who has not. */
export function CheckInDigest({
  organizationId,
  projectKey,
  sprintId,
  issueHref,
}: CheckInDigestProps) {
  const { t } = useTranslation('checkIns');
  const headingId = useId();
  const digest = useQuery(checkInDigestQuery(organizationId, projectKey, sprintId));
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
        {t('digest.title')}
      </h3>
      {/* A failed refetch keeps the loaded digest on the screen. */}
      {digest.data ? (
        <>
          <TodayDigest digest={digest.data} issueHref={issueHref} />
          <ConfidenceTrend days={digest.data.trend} emptyText={t('digest.noTrend')} />
        </>
      ) : digest.error ? (
        <Alert variant="destructive">
          <AlertTitle>{t('digest.failed')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void digest.refetch()}>
              {t('digest.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <DigestSkeleton />
      )}
    </section>
  );
}

function DigestSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <div className="flex justify-between gap-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-6 w-48" />
      </div>
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
    </div>
  );
}

function TodayDigest({
  digest,
  issueHref,
}: {
  digest: CheckInDigestResponse;
  issueHref: (key: string) => string;
}) {
  const { t, i18n } = useTranslation('checkIns');
  const missingId = useId();
  const { isWorkingDay, checkIns, missing, averageConfidence } = digest;
  if (!isWorkingDay) return <p>{t('digest.notWorkingDay')}</p>;
  return (
    <>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        <p>
          {t('digest.progress', { done: checkIns.length, total: checkIns.length + missing.length })}
        </p>
        <p>
          {averageConfidence === null
            ? t('digest.noAverage')
            : t('digest.average', { value: formatAverage(averageConfidence, i18n.language) })}
        </p>
      </div>
      {checkIns.length === 0 ? (
        <p>{t('digest.empty')}</p>
      ) : (
        <ul className="divide-y">
          {checkIns.map((entry) => (
            <CheckInDigestRow key={entry.checkIn.id} entry={entry} issueHref={issueHref} />
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 id={missingId} className="font-medium">
            {t('digest.missing')}
          </h4>
          <ul aria-labelledby={missingId} className="flex flex-col gap-2">
            {missing.map((user) => (
              <li key={user.userId} className="flex items-center gap-2">
                <UserAvatar user={{ ...user, id: user.userId }} decorative size="sm" />
                <span className="min-w-0 wrap-anywhere">{user.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
