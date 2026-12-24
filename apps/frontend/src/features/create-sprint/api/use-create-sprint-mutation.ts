import {
  createSprintRequestSchema,
  sprintSchema,
  type BacklogResponse,
  type CreateSprintRequest,
  type Sprint,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { issueKeys } from '@/entities/issue';
import { isActiveSprintSection, sprintKeys } from '@/entities/sprint';
import { apiFetch } from '@/shared/api/http';

/** Sprints go by the start date, and the number breaks a tie. */
function startsBefore(a: Sprint, b: Sprint) {
  return a.startDate === b.startDate ? a.number < b.number : a.startDate < b.startDate;
}

/**
 * Puts the section of the sprint among the planned sprint sections, in front of the backlog
 * section. The section of the active sprint stays first.
 */
function withSprint(backlog: BacklogResponse | undefined, sprint: Sprint) {
  if (!backlog) return backlog;
  if (backlog.sections.some((s) => s.kind === 'sprint' && s.sprint.id === sprint.id)) {
    return backlog;
  }
  const sections = [...backlog.sections];
  const index = sections.findIndex(
    (section) =>
      section.kind === 'backlog' ||
      (!isActiveSprintSection(section) && startsBefore(sprint, section.sprint)),
  );
  sections.splice(index === -1 ? sections.length : index, 0, {
    kind: 'sprint',
    sprint,
    issues: [],
  });
  return { ...backlog, sections };
}

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/sprints`. The new section appears in the
 * cached backlog at once, and the backlog and the defaults of the next sprint are refetched.
 */
export function useCreateSprintMutation(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  return useMutation<Sprint, Error, CreateSprintRequest>({
    mutationFn: (request) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/sprints`,
        {
          method: 'POST',
          body: createSprintRequestSchema.parse(request),
          schema: sprintSchema,
        },
      ),
    onSuccess: (sprint) => {
      queryClient.setQueryData<BacklogResponse>(backlogKey, (backlog) =>
        withSprint(backlog, sprint),
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: backlogKey }),
        queryClient.invalidateQueries({
          queryKey: sprintKeys.defaults(organizationId, projectKey),
        }),
      ]);
    },
  });
}
