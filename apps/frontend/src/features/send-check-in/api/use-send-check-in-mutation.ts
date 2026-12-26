import {
  checkInIssuesUnavailableDetailsSchema,
  checkInSchema,
  createCheckInRequestSchema,
} from '@takt/contracts';
import type {
  CheckIn,
  CreateCheckInRequest,
  MyCheckInResponse,
  TodayCheckInsResponse,
} from '@takt/contracts';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { checkInKeys } from '@/entities/check-in';
import { issueKeys } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

// The refusals that the user cannot fix in the form.
const REFUSALS = {
  CHECK_IN_ALREADY_SENT: 'alreadySent',
  CHECK_IN_NOT_WORKING_DAY: 'notWorkingDay',
  SPRINT_NOT_ACTIVE: 'sprintCompleted',
  SPRINT_NOT_FOUND: 'sprintCompleted',
} as const;

/** Why the server has refused the check-in for good, or `undefined` for any other error. */
export function checkInRefusal(error: unknown) {
  const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
  return code && code in REFUSALS ? REFUSALS[code as keyof typeof REFUSALS] : undefined;
}

/** The chosen issues that the server can no longer block, or none for any other error. */
export function unavailableIssueIds(error: unknown): string[] {
  if (!(error instanceof ApiRequestError)) return [];
  if (error.apiError.code !== 'CHECK_IN_ISSUES_UNAVAILABLE') return [];
  const details = checkInIssuesUnavailableDetailsSchema.safeParse(error.apiError.details);
  return details.success ? details.data.issueIds : [];
}

const sendKey = (sprintId: string) => ['send-check-in', sprintId];

/** Tells that a check-in of the sprint is being sent, for those who do not own the mutation. */
export function useIsSendingCheckIn(sprintId: string): boolean {
  return useIsMutating({ mutationKey: sendKey(sprintId) }) > 0;
}

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins`. The answers go
 * to the cache at once, also when the component that has sent them is gone already.
 */
export function useSendCheckInMutation(
  organizationId: string,
  projectKey: string,
  sprintId: string,
) {
  const queryClient = useQueryClient();
  return useMutation<CheckIn, Error, CreateCheckInRequest>({
    mutationKey: sendKey(sprintId),
    mutationFn: (request) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintId}/check-ins`,
        {
          method: 'POST',
          body: createCheckInRequestSchema.parse(request),
          schema: checkInSchema,
        },
      ),
    onSuccess: (checkIn, request) => {
      // Wider than needed: the backlog, board, cards, histories and «Мои задачи» all show the
      // block, and one key per issue is not needed this way. The request is the source, as the
      // response leaves out a deleted issue.
      if (request.linkedIssueIds.length > 0) {
        for (const queryKey of [
          issueKeys.all(organizationId),
          issueHistoryKeys.all(organizationId),
        ]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }
      queryClient.setQueryData<MyCheckInResponse>(
        checkInKeys.mine(organizationId, projectKey, sprintId),
        { canCheckIn: false, checkIn },
      );
      queryClient.setQueryData<TodayCheckInsResponse>(
        checkInKeys.today(organizationId),
        (today) =>
          today && {
            sprints: today.sprints.map((sprint) =>
              sprint.sprintId === sprintId ? { ...sprint, state: 'sent' } : sprint,
            ),
          },
      );
      // The confidence of any check-in moves the Pulse, which the cards of the home show.
      void queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) });
      // Not awaited: the caller closes the form without waiting for the refetch.
      void queryClient.invalidateQueries({ queryKey: checkInKeys.all(organizationId) });
      void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
    },
    onError: (error) => {
      if (unavailableIssueIds(error).length > 0) {
        // The list of the picker is read from the board.
        void queryClient.invalidateQueries({
          queryKey: issueKeys.board(organizationId, projectKey),
        });
      }
      if (!checkInRefusal(error)) return;
      // Not awaited, as above.
      void queryClient.invalidateQueries({ queryKey: checkInKeys.all(organizationId) });
      void queryClient.invalidateQueries({ queryKey: sprintKeys.all(organizationId) });
      void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
    },
  });
}
