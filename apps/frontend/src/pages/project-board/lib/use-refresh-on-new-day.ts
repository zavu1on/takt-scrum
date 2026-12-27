import { useEffect, useEffectEvent } from 'react';

const CHECK_INTERVAL_MS = 60_000;

interface RefreshOnNewDayOptions {
  /** The time zone of the organization: it decides which day is today. */
  timeZone: string | undefined;
  /** When the data was read with success last time, as `dataUpdatedAt`. Zero without data. */
  readAt: number;
  refresh: () => void;
}

/**
 * Calls `refresh` when the data on the screen was read on an earlier day of the organization. It
 * checks once a minute and only in a visible tab: a hidden one refreshes when it gets the focus.
 * The check looks at the time of the read, so a failed refresh is tried again a minute later.
 */
export function useRefreshOnNewDay({ timeZone, readAt, refresh }: RefreshOnNewDayOptions) {
  const check = useEffectEvent(() => {
    if (!timeZone || !readAt || document.visibilityState !== 'visible') return;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone });
    if (day.format(Date.now()) !== day.format(readAt)) refresh();
  });

  useEffect(() => {
    const timer = setInterval(() => check(), CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
}
