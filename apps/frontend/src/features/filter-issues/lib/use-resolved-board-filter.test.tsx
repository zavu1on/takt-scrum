import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { backlogIs, labelsAre, makeIssue, makeLabel } from '@/test/issues';
import { makeProjectMember, projectMembersAre } from '@/test/projects';
import { server } from '@/test/server';
import { useResolvedBoardFilter } from './use-resolved-board-filter';

function Probe() {
  const { filter, setFilter, options, isActive } = useResolvedBoardFilter('org', 'TKT');
  return (
    <>
      <output>
        {JSON.stringify({
          filter,
          epics: options.epics.map(({ key }) => key),
          assignees: options.assignees.map(({ name }) => name),
          labels: options.labels.map(({ name }) => name),
          isActive,
        })}
      </output>
      <button onClick={() => setFilter({ ...filter, types: ['story'] })}>story</button>
    </>
  );
}

const state = () => JSON.parse(screen.getByRole('status').textContent ?? '{}') as object;

function renderAt(url: string) {
  const router = createMemoryRouter([{ path: '*', element: <Probe /> }], {
    initialEntries: [url],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

function serveValues() {
  server.use(
    backlogIs([makeIssue({ type: 'epic', title: 'Онбординг', key: 'TKT-1' })]),
    projectMembersAre([
      makeProjectMember({ name: 'Анна', role: 'lead' }),
      makeProjectMember({ name: 'Вера', role: 'member' }),
      makeProjectMember({ name: 'Борис', role: 'viewer' }),
    ]),
    labelsAre([makeLabel({ name: 'backend' }), makeLabel({ name: 'api' })]),
  );
}

describe('useResolvedBoardFilter', () => {
  it('offers the epics, the assignable members and the labels of the project', async () => {
    serveValues();
    renderAt('/board');
    await waitFor(() =>
      expect(state()).toMatchObject({
        epics: ['TKT-1'],
        assignees: ['Анна', 'Вера'],
        labels: ['backend', 'api'],
        isActive: false,
      }),
    );
  });

  it('drops an unknown type and label of the address', async () => {
    serveValues();
    renderAt('/board?type=bug&type=unknown&label=ghost&priority=high&ready=1&q=text');
    await waitFor(() =>
      expect(state()).toMatchObject({
        filter: { types: ['bug'], epicIds: [], assigneeIds: [], labelIds: [] },
        labels: ['backend', 'api'],
      }),
    );
    expect(Object.keys((state() as { filter: object }).filter)).toEqual([
      'types',
      'epicIds',
      'assigneeIds',
      'labelIds',
    ]);
  });

  it('is not active by the priority, ready and search of the address', async () => {
    serveValues();
    renderAt('/board?priority=high&ready=1&q=text');
    await waitFor(() => expect(state()).toMatchObject({ epics: ['TKT-1'], isActive: false }));
  });

  it('writes the chosen values into the address by replacing the history entry', async () => {
    serveValues();
    const router = renderAt('/board?priority=high');
    await userEvent.click(screen.getByRole('button', { name: 'story' }));
    await waitFor(() => expect(router.state.location.search).toBe('?priority=high&type=story'));
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
