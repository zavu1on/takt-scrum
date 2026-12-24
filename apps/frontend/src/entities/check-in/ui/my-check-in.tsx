import type { CheckIn } from '@takt/contracts';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { CONFIDENCE_EMOJI } from '../model/confidence';

interface MyCheckInProps {
  checkIn: CheckIn;
  /** Lets the caller move the focus to the heading, which is not in the tab order. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The answers of the current user to today's check-in. */
export function MyCheckIn({ checkIn, headingRef }: MyCheckInProps) {
  const { t } = useTranslation('checkIns');
  const headingId = useId();
  const answers = [
    { label: t('fields.done'), text: checkIn.doneText },
    { label: t('fields.plan'), text: checkIn.planText },
    { label: t('fields.blockers'), text: checkIn.blockersText ?? t('answers.noBlockers') },
    {
      label: t('confidence.label'),
      text: `${CONFIDENCE_EMOJI[checkIn.confidence]} ${t('confidence.value', { value: checkIn.confidence })}`,
    },
  ];
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        className="self-start rounded-sm font-display text-lg leading-tight font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t('answers.title')}
      </h3>
      <dl className="flex flex-col gap-3">
        {answers.map(({ label, text }) => (
          <div key={label} className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="wrap-anywhere whitespace-pre-wrap">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
