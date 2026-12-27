import type { CheckIn } from '@takt/contracts';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckInAnswers } from './check-in-answers';

interface MyCheckInProps {
  checkIn: CheckIn;
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
  /** Lets the caller move the focus to the heading, which is not in the tab order. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The answers of the current user to today's check-in. */
export function MyCheckIn({ checkIn, issueHref, headingRef }: MyCheckInProps) {
  const { t } = useTranslation('checkIns');
  const headingId = useId();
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
      <CheckInAnswers checkIn={checkIn} issueHref={issueHref} />
    </section>
  );
}
