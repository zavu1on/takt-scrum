import { projectUpdateSchema, type ProjectUpdateKind } from '@takt/contracts';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useEventStream } from '@/shared/lib/event-stream';

interface ProjectUpdatesOptions {
  organizationId: string;
  projectKey: string;
  /** The messages the page listens to. */
  kind: ProjectUpdateKind;
  /** The page asks for the stream once its data is on the screen. */
  enabled: boolean;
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
 * While own mutations run, the signal waits and `onChange` is called once after the last of them. A
 * read in the middle of a move would put the card back to its old place.
 */
export function useProjectUpdates({
  organizationId,
  projectKey,
  kind,
  enabled,
  onChange,
}: ProjectUpdatesOptions) {
  const url = enabled
    ? `/api/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/updates`
    : null;
  const queryClient = useQueryClient();
  const waiting = useRef(false);

  function signal() {
    waiting.current = queryClient.isMutating() > 0;
    if (!waiting.current) onChange();
  }

  const signalAgain = useEffectEvent(() => {
    if (waiting.current) signal();
  });

  useEffect(() => {
    // The cache also tells about a mutation hook that is being rendered, so the call is put off.
    const unsubscribe = queryClient
      .getMutationCache()
      .subscribe(notifyManager.batchCalls(() => signalAgain()));
    return () => {
      unsubscribe();
      // The page of another project or sprint reads its own data when its stream opens.
      waiting.current = false;
    };
  }, [queryClient, url, kind]);

  useEventStream(url, {
    onOpen: signal,
    onMessage: (data) => {
      if (kindOf(data) === kind) signal();
    },
  });
}
