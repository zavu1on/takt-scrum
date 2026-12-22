import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { backlogQuery } from '@/entities/issue';
import { projectLabelsQuery } from '@/entities/label';
import { projectMembersQuery } from '@/entities/project';
import type { IssueFilterIds } from '../model';
import type { IssueFilterBarOptions } from '../ui/multi-filter';

/**
 * Loads the values that the filters offer: the epics, the assignable members and the labels of
 * the project.
 */
export function useIssueFilterOptions(organizationId: string, projectKey: string) {
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const { data: members } = useQuery(projectMembersQuery(organizationId, projectKey));
  const { data: labels } = useQuery(projectLabelsQuery(organizationId, projectKey));
  const backlogIssues = data?.sections.find((section) => section.kind === 'backlog')?.issues;
  const options = useMemo<IssueFilterBarOptions>(() => {
    const epics = (backlogIssues ?? []).filter((issue) => issue.type === 'epic');
    const assignees = (members ?? [])
      .filter((member) => member.role !== 'viewer')
      .map(({ userId, name, avatarUrl }) => ({ userId, name, avatarUrl }));
    return { epics, assignees, labels: labels ?? [] };
  }, [backlogIssues, members, labels]);
  /** The ids of the loaded lists, for `knownValues`. */
  const ids = useMemo<IssueFilterIds>(
    () => ({
      epicIds: backlogIssues ? options.epics.map(({ id }) => id) : undefined,
      assigneeIds: members ? options.assignees.map(({ userId }) => userId) : undefined,
      labelIds: labels?.map(({ id }) => id),
    }),
    [backlogIssues, members, labels, options],
  );
  return {
    options,
    ids,
    /** Whether the backlog is loaded, so the options hold the epics. */
    isReady: Boolean(backlogIssues),
  };
}
