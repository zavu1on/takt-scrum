import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { backlogIs, labelsAre, makeIssue, makeLabel } from '@/test/issues';
import { makeProjectMember, projectMembersAre } from '@/test/projects';
import { server } from '@/test/server';
import { BacklogFilterPanel } from './backlog-filter-panel';

function renderPanel() {
  const router = createMemoryRouter(
    [{ path: '*', element: <BacklogFilterPanel organizationId="org" projectKey="TKT" /> }],
    { initialEntries: ['/p'] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function optionsOf(filter: string) {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${filter}`) }));
  const names = (await screen.findAllByRole('option')).map((option) => option.textContent);
  await userEvent.keyboard('{Escape}');
  return names;
}

describe('BacklogFilterPanel', () => {
  it('offers the epics, the assignees without Viewers and the labels of the project', async () => {
    server.use(
      backlogIs([
        makeIssue({ key: 'TKT-1', type: 'epic', title: 'Онбординг' }),
        makeIssue({ key: 'TKT-2', type: 'epic', title: 'Отчёты' }),
        makeIssue({ key: 'TKT-3', type: 'story' }),
      ]),
      projectMembersAre([
        makeProjectMember({ name: 'Анна', role: 'lead' }),
        makeProjectMember({ name: 'Вера', role: 'member' }),
        makeProjectMember({ name: 'Борис', role: 'viewer' }),
      ]),
      labelsAre([makeLabel({ name: 'backend' }), makeLabel({ name: 'api' })]),
    );
    renderPanel();
    expect(await optionsOf('Эпик')).toEqual(['Без эпика', 'TKT-1 Онбординг', 'TKT-2 Отчёты']);
    expect(await optionsOf('Исполнитель')).toEqual(['Без исполнителя', 'ААнна', 'ВВера']);
    expect(await optionsOf('Метка')).toEqual(['backend', 'api']);
  });

  it('offers the types and the priorities', async () => {
    server.use(backlogIs([makeIssue()]), projectMembersAre([]), labelsAre([]));
    renderPanel();
    expect(await optionsOf('Тип')).toEqual(['Epic', 'Story', 'Task', 'Bug']);
    expect(await optionsOf('Приоритет')).toEqual(['Срочный', 'Высокий', 'Средний', 'Низкий']);
  });

  it('writes a chosen type into the address', async () => {
    server.use(backlogIs([makeIssue()]), projectMembersAre([]), labelsAre([]));
    const router = renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Тип/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'Bug' }));
    expect(router.state.location.search).toBe('?type=bug');
  });
});
