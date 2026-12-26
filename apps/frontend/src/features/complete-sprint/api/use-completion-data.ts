import { useQuery } from '@tanstack/react-query';
import { backlogQuery, boardQuery } from '@/entities/issue';
import { sprintPulseQuery } from '@/entities/pulse';
import {
  plannedSprintSections,
  sprintCompletionSummary,
  sprintDefaultsQuery,
} from '@/entities/sprint';

/**
 * Loads what the dialog of the completion shows. The completion cannot be undone, so a cached
 * answer is never enough: `data` stays empty until the server answers after the opening.
 *
 * The Pulse only informs the user, so it loads apart and never holds back the completion. It
 * follows the same rule: `pulse` stays empty until the server answers after the opening.
 */
export function useCompletionData(organizationId: string, projectKey: string, sprintId: string) {
  const pulse = useQuery(sprintPulseQuery(organizationId, projectKey, sprintId));
  const board = useQuery({ ...boardQuery(organizationId, projectKey), staleTime: 0 });
  const backlog = useQuery({ ...backlogQuery(organizationId, projectKey), staleTime: 0 });
  const ready = board.isFetchedAfterMount && backlog.isFetchedAfterMount;
  // A fresh board without this sprint means that someone else has completed it.
  const gone = ready && !board.isError && !!board.data && board.data.sprint?.id !== sprintId;
  const summary = ready && !gone && board.data ? sprintCompletionSummary(board.data) : null;
  const planned =
    ready && backlog.data ? plannedSprintSections(backlog.data)[0]?.sprint : undefined;
  // The number and the dates of a new sprint matter only when there is something to move into it.
  const needsDefaults = !planned && !!summary && summary.openIssues.length > 0;
  const defaults = useQuery({
    ...sprintDefaultsQuery(organizationId, projectKey),
    staleTime: 0,
    enabled: needsDefaults,
  });
  const newSprint = needsDefaults && defaults.isFetchedAfterMount ? defaults.data : undefined;
  const needed = needsDefaults ? [board, backlog, defaults] : [board, backlog];
  // A failed read leaves the old cache in the query, so the error wins over the data.
  const failed = needed.filter((query) => query.isError);
  return {
    pulse: pulse.isFetchedAfterMount && !pulse.isError ? pulse.data : undefined,
    pulseFailed: pulse.isFetchedAfterMount && pulse.isError,
    gone,
    failed: failed.length > 0,
    retry: () => failed.forEach((query) => void query.refetch()),
    data:
      !failed.length && summary && (!needsDefaults || newSprint)
        ? { summary, planned, newSprint }
        : null,
  };
}
