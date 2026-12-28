import type { BacklogResponse, CreateSprintRequest } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { issueKeys } from '@/entities/issue';
import { ThemeProvider } from '@/shared/lib/theme';
import { makeSprint, makeSprintSection } from '@/test/issues';
import { server } from '@/test/server';
import {
  sprintCreationFails,
  sprintDefaultsAre,
  sprintDefaultsFail,
  sprintIsCreated,
} from '@/test/sprints';
import { CreateSprintButton } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';
const DEFAULTS = { number: 2, startDate: '2027-01-18', endDate: '2027-01-31' };

function setup(first = makeSprintSection(makeSprint({ number: 1, name: 'Спринт 1' }))) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const backlog: BacklogResponse = {
    sections: [first, { kind: 'backlog', issues: [] }],
    velocity: null,
    velocitySprints: 0,
  };
  client.setQueryData(issueKeys.backlog(ORG_ID, 'TKT'), backlog);
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <CreateSprintButton organizationId={ORG_ID} projectKey="TKT" />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { client, user: userEvent.setup() };
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Создать спринт' }));
  return screen.findByRole('dialog', { name: 'Новый спринт' });
}

describe('CreateSprintButton', () => {
  it('opens the dialog with the name and the dates from the defaults', async () => {
    server.use(sprintDefaultsAre(DEFAULTS));
    const { user } = setup();
    await openDialog(user);

    expect(await screen.findByLabelText('Название')).toHaveValue('Спринт 2');
    expect(screen.getByLabelText('Начало')).toHaveValue('2027-01-18');
    expect(screen.getByLabelText('Конец')).toHaveValue('2027-01-31');
  });

  it('shows a skeleton and a disabled submit while the defaults load', async () => {
    let open = false;
    const release = () => {
      open = true;
    };
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/defaults', async () => {
        await vi.waitUntil(() => open);
        return HttpResponse.json(DEFAULTS);
      }),
    );
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Создать' })).toBeDisabled();
    release();
    await screen.findByLabelText('Название');
    expect(screen.getByRole('button', { name: 'Создать' })).toBeEnabled();
  });

  it('shows an error with a retry when the defaults fail to load', async () => {
    server.use(sprintDefaultsFail());
    const { user } = setup();
    await openDialog(user);
    expect(await screen.findByText('Не удалось загрузить значения по умолчанию')).toBeVisible();

    server.use(sprintDefaultsAre(DEFAULTS));
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByLabelText('Название')).toHaveValue('Спринт 2');
  });

  it('creates the sprint with the changed name, closes and puts its section before the backlog', async () => {
    const created: CreateSprintRequest[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCreated((body) => created.push(body)),
    );
    const { user, client } = setup();
    await openDialog(user);
    const name = await screen.findByLabelText('Название');
    await user.clear(name);
    await user.type(name, 'Релиз 1.0');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(created).toEqual([
      { name: 'Релиз 1.0', startDate: '2027-01-18', endDate: '2027-01-31' },
    ]);
    const sections = client.getQueryData<BacklogResponse>(
      issueKeys.backlog(ORG_ID, 'TKT'),
    )!.sections;
    expect(
      sections.map((section) => (section.kind === 'sprint' ? section.sprint.name : 'backlog')),
    ).toEqual(['Спринт 1', 'Релиз 1.0', 'backlog']);
  });

  it('puts the new section after the active sprint even when it starts earlier', async () => {
    server.use(sprintDefaultsAre(DEFAULTS), sprintIsCreated());
    const active = makeSprintSection(
      makeSprint({ number: 1, name: 'Спринт 1', status: 'active', startDate: '2027-02-01' }),
    );
    const { user, client } = setup(active);
    await openDialog(user);
    await screen.findByLabelText('Название');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const sections = client.getQueryData<BacklogResponse>(
      issueKeys.backlog(ORG_ID, 'TKT'),
    )!.sections;
    expect(
      sections.map((section) => (section.kind === 'sprint' ? section.sprint.name : 'backlog')),
    ).toEqual(['Спринт 1', 'Спринт 2', 'backlog']);
  });

  it('closes on Esc and on «Отмена» without a request', async () => {
    const created: CreateSprintRequest[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCreated((body) => created.push(body)),
    );
    const { user } = setup();
    await openDialog(user);
    await screen.findByLabelText('Название');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await openDialog(user);
    await screen.findByLabelText('Название');
    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(created).toEqual([]);
  });

  it('asks for a name and sends no request when the name is empty', async () => {
    const created: CreateSprintRequest[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCreated((body) => created.push(body)),
    );
    const { user } = setup();
    await openDialog(user);
    await user.clear(await screen.findByLabelText('Название'));
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Введите название спринта')).toBeInTheDocument();
    expect(created).toEqual([]);
  });

  it('rejects an end before the start and sends no request', async () => {
    const created: CreateSprintRequest[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCreated((body) => created.push(body)),
    );
    const { user } = setup();
    await openDialog(user);
    const end = await screen.findByLabelText('Конец');
    await user.clear(end);
    await user.type(end, '2027-01-10');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(
      await screen.findByText('Конец спринта не может быть раньше начала'),
    ).toBeInTheDocument();
    expect(created).toEqual([]);
  });

  it('keeps the dialog and the entered values when the server fails', async () => {
    server.use(sprintDefaultsAre(DEFAULTS), sprintCreationFails());
    const { user } = setup();
    await openDialog(user);
    const name = await screen.findByLabelText('Название');
    await user.clear(name);
    await user.type(name, 'Релиз 1.0');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Не удалось создать спринт')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Новый спринт' })).toBeInTheDocument();
    expect(screen.getByLabelText('Название')).toHaveValue('Релиз 1.0');
    expect(screen.getByLabelText('Начало')).toHaveValue('2027-01-18');
    expect(screen.getByLabelText('Конец')).toHaveValue('2027-01-31');
  });
});
