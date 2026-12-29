import type { BacklogResponse, StartSprintRequest } from '@takt/contracts';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { backlogQuery, boardQuery } from '@/entities/issue';
import { ThemeProvider } from '@/shared/lib/theme';
import {
  backlogSectionsAre,
  boardSprintIs,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { server } from '@/test/server';
import { sprintIsStarted, sprintStartFails } from '@/test/sprints';
import { StartSprintButton } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';

function Probe() {
  useQuery(backlogQuery(ORG_ID, 'TKT'));
  return null;
}

function setup(points: (1 | 2 | 3 | 5 | 8 | 13 | 21)[] = [5, 3]) {
  const section = makeSprintSection(
    makeSprint({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' }),
    points.map((storyPoints) => makeIssue({ storyPoints })),
  );
  const backlog: BacklogResponse = {
    sections: [section, { kind: 'backlog', issues: [] }],
    velocity: 20,
    velocitySprints: 3,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // The button reads the backlog from props, the refetch goes through the shared query.
  client.setQueryData(backlogQuery(ORG_ID, 'TKT').queryKey, backlog);
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <Probe />
        <StartSprintButton
          organizationId={ORG_ID}
          projectKey="TKT"
          section={section}
          backlog={backlog}
        />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { user: userEvent.setup(), section, backlog, client };
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Начать спринт' }));
  return screen.findByRole('dialog', { name: 'Начать «Спринт 1»' });
}

describe('StartSprintButton', () => {
  it('sends the goal and the changed end date, then closes and refetches the backlog', async () => {
    const started: { request: StartSprintRequest; id: string }[] = [];
    let backlogRequests = 0;
    server.use(
      sprintIsStarted((request, id) => started.push({ request, id })),
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () => {
        backlogRequests += 1;
        return HttpResponse.json({
          sections: [],
          velocity: null,
          velocitySprints: 0,
        } satisfies BacklogResponse);
      }),
    );
    const { user, section } = setup();
    await openDialog(user);
    await user.type(screen.getByLabelText('Цель спринта'), 'Запустить онбординг');
    const end = screen.getByLabelText('Конец');
    await user.clear(end);
    await user.type(end, '2027-01-24');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Начать спринт' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(started).toEqual([
      {
        id: section.sprint.id,
        request: { goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-24' },
      },
    ]);
    await waitFor(() => expect(backlogRequests).toBeGreaterThan(0));
  });

  it('makes the cached board stale, so it shows the started sprint', async () => {
    server.use(sprintIsStarted(), backlogSectionsAre([]));
    const { user, client } = setup();
    const board = boardQuery(ORG_ID, 'TKT');
    client.setQueryData(board.queryKey, { sprint: null, issues: [] });
    server.use(boardSprintIs(makeSprint({ name: 'Спринт 1', status: 'active' })));
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText('Цель спринта'), 'Цель');
    await user.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Data that is still fresh for the reader comes from the cache unless the start invalidated it.
    const read = await client.fetchQuery({ ...board, staleTime: 60_000 });

    expect(read.sprint?.name).toBe('Спринт 1');
  });

  it('starts despite the velocity warning', async () => {
    const started: StartSprintRequest[] = [];
    server.use(
      sprintIsStarted((request) => started.push(request)),
      backlogSectionsAre([]),
    );
    const { user } = setup([21, 3]);
    const dialog = await openDialog(user);
    expect(within(dialog).getByText(/Оценка спринта превышает/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Цель спринта'), 'Цель');
    await user.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(started).toHaveLength(1);
  });

  it.each([
    ['ACTIVE_SPRINT_EXISTS', 409, 'В проекте уже идёт спринт'],
    ['SPRINT_HAS_NO_ISSUES', 409, 'Добавьте задачи в спринт'],
    [undefined, 500, 'Не удалось начать спринт'],
  ])('keeps the dialog with the goal on %s', async (code, status, text) => {
    server.use(sprintStartFails(status, code), backlogSectionsAre([]));
    const { user } = setup();
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText('Цель спринта'), 'Моя цель');
    await user.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(text);
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText('Цель спринта')).toHaveValue('Моя цель');
  });

  it.each([
    [
      'Отмена',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Отмена' })),
    ],
    ['Esc', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('reopens with a clean form after %s', async (_name, close) => {
    server.use(sprintStartFails(500), backlogSectionsAre([]));
    const { user } = setup();
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText('Цель спринта'), 'Старая цель');
    const end = screen.getByLabelText('Конец');
    await user.clear(end);
    await user.type(end, '2027-01-24');
    await user.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Не удалось начать спринт');

    await close(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const reopened = await openDialog(user);

    expect(within(reopened).getByLabelText('Цель спринта')).toHaveValue('');
    expect(within(reopened).getByLabelText('Начало')).toHaveValue('2027-01-04');
    expect(within(reopened).getByLabelText('Конец')).toHaveValue('2027-01-17');
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument();
  });
});
