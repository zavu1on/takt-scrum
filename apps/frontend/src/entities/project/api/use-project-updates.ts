import { projectUpdateSchema, type ProjectUpdateKind } from '@takt/contracts';
import { hashKey, notifyManager, type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useEventStream } from '@/shared/lib/event-stream';

interface ProjectUpdatesOptions {
  organizationId: string;
  projectKey: string;
  /** The messages the page listens to. */
  kind: ProjectUpdateKind;
  /** The page asks for the stream once its data is on the screen. */
  enabled: boolean;
  /** The query with the data of the page. No signal is passed on while it is being read. */
  queryKey: QueryKey;
  /** Reads the data of the page again. */
  onChange: () => void;
}

function kindOf(data: string) {
  try {
    return projectUpdateSchema.safeParse(JSON.parse(data)).data?.kind;
  } catch {
    return undefined;
  }
}

/**
 * Listens to the changes of a project while the tab is visible. `onChange` is called for a message
 * of the given kind and for every open of the connection, so a change made without a connection is
 * not lost.
 *
 * While own mutations or a read of `queryKey` run, the signal waits, and `onChange` is called once
 * after the last of them. A read in the middle of a move would put the card back to its old place.
 * A read that a message cancels would never end in a burst of messages, and each message would cost
 * a request. The waiting signal is not dropped, because the running read may have started before
 * the change. A burst of messages thus costs at most the running read and one following read.
 */
export function useProjectUpdates({
  organizationId,
  projectKey,
  kind,
  enabled,
  queryKey,
  onChange,
}: ProjectUpdatesOptions) {
  const url = enabled
    ? `/api/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/updates`
    : null;
  const queryClient = useQueryClient();
  const waiting = useRef(false);

  const queryHash = hashKey(queryKey);

  function signal() {
    waiting.current = queryClient.isMutating() > 0 || queryClient.isFetching({ queryKey }) > 0;
    if (!waiting.current) onChange();
  }

  const signalAgain = useEffectEvent(() => {
    if (waiting.current) signal();
  });

  useEffect(() => {
    // The caches also tell about a hook that is being rendered, so the call is put off.
    const retry = notifyManager.batchCalls(() => signalAgain());
    const unsubscribeMutations = queryClient.getMutationCache().subscribe(retry);
    const unsubscribeQueries = queryClient.getQueryCache().subscribe(retry);
    return () => {
      unsubscribeMutations();
      unsubscribeQueries();
      // The page of another project or sprint reads its own data when it is shown.
      waiting.current = false;
    };
  }, [queryClient, url, kind, queryHash]);

  useEventStream(url, {
    onOpen: signal,
    onMessage: (data) => {
      if (kindOf(data) === kind) signal();
    },
  });
}
