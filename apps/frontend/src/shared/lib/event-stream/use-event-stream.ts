import { useEffect, useEffectEvent } from 'react';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

interface EventStreamHandlers {
  /** Called every time the connection opens, the first time too. */
  onOpen: () => void;
  onMessage: (data: string) => void;
}

/**
 * Holds one `EventSource` while the tab is visible. A broken connection is closed and opened again
 * after 1, 2, 4 and so on up to 30 seconds, and a successful open starts the count again. The retry
 * of the browser is not used: it gives up after any answer but `200`, and the proxy answers `500`
 * while the server restarts.
 * @param url The address of the stream, or `null` to hold no connection.
 */
export function useEventStream(url: string | null, { onOpen, onMessage }: EventStreamHandlers) {
  const opened = useEffectEvent(onOpen);
  const received = useEffectEvent(onMessage);

  useEffect(() => {
    if (!url) return;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    function close() {
      clearTimeout(retry);
      retry = undefined;
      source?.close();
      source = null;
    }

    function open(address: string) {
      close();
      source = new EventSource(address);
      source.onopen = () => {
        failures = 0;
        opened();
      };
      source.onmessage = (event: MessageEvent<string>) => received(event.data);
      source.onerror = () => {
        close();
        retry = setTimeout(
          () => open(address),
          Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS),
        );
        failures += 1;
      };
    }

    function followVisibility() {
      if (document.visibilityState !== 'visible') close();
      else if (!source && retry === undefined) open(url!);
    }

    followVisibility();
    document.addEventListener('visibilitychange', followVisibility);
    return () => {
      document.removeEventListener('visibilitychange', followVisibility);
      close();
    };
  }, [url]);
}
