import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { backlogQuery } from '@/entities/issue';
import { projectLabelsQuery } from '@/entities/label';
import { projectMembersQuery } from '@/entities/project';
import { isBacklogFilterActive, knownValues, type BacklogFilter } from '../model';
import type { BacklogFilterBarOptions } from '../ui/backlog-filter-bar';
import { useBacklogFilter } from './use-backlog-filter';

interface ResolvedBacklogFilter {
  /** The filter of the address without the ids that no loaded list knows. */
  filter: BacklogFilter;
  setFilter: (next: BacklogFilter) => void;
  /** The values the filters offer. */
  options: BacklogFilterBarOptions;
  isActive: boolean;
  /** Whether the backlog is loaded, so the options hold the epics. */
  isReady: boolean;
}

/**
 * The backlog filter of the page address, resolved against the epics, members and labels of the
 * project. An id from the address that no loaded list knows is ignored, and the address stays as it is.
 */
export function useResolvedBacklogFilter(
  organizationId: string,
  projectKey: string,
): ResolvedBacklogFilter {
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const { data: members } = useQuery(projectMembersQuery(organizationId, projectKey));
  const { data: labels } = useQuery(projectLabelsQuery(organizationId, projectKey));
  const [urlFilter, setFilter] = useBacklogFilter();
  const backlogIssues = data?.sections.find((section) => section.kind === 'backlog')?.issues;
  const options = useMemo<BacklogFilterBarOptions>(() => {
    const epics = (backlogIssues ?? []).filter((issue) => issue.type === 'epic');
    const assignees = (members ?? [])
      .filter((member) => member.role !== 'viewer')
      .map(({ userId, name, avatarUrl }) => ({ userId, name, avatarUrl }));
    return { epics, assignees, labels: labels ?? [] };
  }, [backlogIssues, members, labels]);
  const filter = useMemo(
    () =>
      knownValues(urlFilter, {
        epicIds: backlogIssues ? options.epics.map(({ id }) => id) : undefined,
        assigneeIds: members ? options.assignees.map(({ userId }) => userId) : undefined,
        labelIds: labels?.map(({ id }) => id),
      }),
    [urlFilter, backlogIssues, members, labels, options],
  );
  return {
    filter,
    setFilter,
    options,
    isActive: isBacklogFilterActive(filter),
    isReady: Boolean(backlogIssues),
  };
}
