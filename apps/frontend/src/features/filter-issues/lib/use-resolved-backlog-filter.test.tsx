import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { backlogIs, labelsAre, makeIssue, makeLabel } from '@/test/issues';
import { makeProjectMember, projectMembersAre } from '@/test/projects';
import { server } from '@/test/server';
import { useResolvedBacklogFilter } from './use-resolved-backlog-filter';

function Probe() {
  const { filter, options, isActive, isReady } = useResolvedBacklogFilter('org', 'TKT');
  return (
    <output>
      {JSON.stringify({
        types: filter.types,
        epicIds: filter.epicIds,
        labelIds: filter.labelIds,
        assigneeIds: filter.assigneeIds,
        epics: options.epics.map(({ key }) => key),
        assignees: options.assignees.map(({ name }) => name),
        labels: options.labels.map(({ name }) => name),
        isActive,
        isReady,
      })}
    </output>
  );
}

async function resolved(url: string) {
  const router = createMemoryRouter([{ path: '*', element: <Probe /> }], {
    initialEntries: [url],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('"isReady":true'));
  return JSON.parse(screen.getByRole('status').textContent ?? '{}') as Record<string, unknown>;
}

describe('useResolvedBacklogFilter', () => {
  it('offers the epics, the assignable members and the labels of the project', async () => {
    const epic = makeIssue({ type: 'epic', title: 'Онбординг', key: 'TKT-1' });
    server.use(
      backlogIs([epic, makeIssue({ type: 'story' })]),
      projectMembersAre([
        makeProjectMember({ name: 'Анна', role: 'lead' }),
        makeProjectMember({ name: 'Борис', role: 'viewer' }),
      ]),
      labelsAre([makeLabel({ name: 'backend' })]),
    );
    const state = await resolved('/p?type=bug');
    expect(state).toMatchObject({
      types: ['bug'],
      epics: ['TKT-1'],
      assignees: ['Анна'],
      labels: ['backend'],
      isActive: true,
    });
  });

  it('ignores the ids of the address that no loaded list knows', async () => {
    server.use(
      backlogIs([makeIssue({ type: 'epic', key: 'TKT-1' })]),
      projectMembersAre([]),
      labelsAre([]),
    );
    const state = await resolved('/p?epic=none&epic=ghost&label=ghost&assignee=ghost');
    expect(state).toMatchObject({ epicIds: ['none'], labelIds: [], assigneeIds: [] });
  });
});
