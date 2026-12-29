import type { SprintReplayResponse } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PulseCardiogram, PulseDays } from '@/entities/pulse';

/** The Pulse of the completed sprint by day. Its last score is the one of the completion day. */
export function ReplayCardiogram({ replay }: { replay: SprintReplayResponse }) {
  const { t } = useTranslation(['retro', 'pulse']);
  const headingId = useId();
  const { cardiogram, completedOn } = replay;
  // The completion day has no score without the final Pulse and a snapshot of that day.
  const finalScore = cardiogram?.days.find(({ date }) => date === completedOn)?.score ?? null;
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h4 id={headingId} className="font-medium">
        {t('replay.cardiogram')}
      </h4>
      {cardiogram ? (
        <>
          <PulseCardiogram
            days={cardiogram.days}
            currentDay={completedOn}
            description={
              finalScore === null
                ? t('pulse:cardiogram.completedWithoutScore')
                : t('pulse:cardiogram.completedDescription', { score: finalScore })
            }
          />
          <PulseDays
            days={cardiogram.days}
            lastDay={completedOn}
            lastDayLabel={t('replay.completionDay')}
          />
        </>
      ) : (
        <p>{t('replay.noData')}</p>
      )}
    </section>
  );
}
