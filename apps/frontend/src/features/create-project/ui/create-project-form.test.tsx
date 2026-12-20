import type { CreateProjectRequest, ProjectResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { projectCreationFails, projectIsCreated, projectKeysAre } from '@/test/projects';
import { server } from '@/test/server';
import { CreateProjectForm } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onCreated = vi.fn<(project: ProjectResponse) => void>();
  render(
    <QueryClientProvider client={client}>
      <CreateProjectForm organizationId={ORG_ID} onCreated={onCreated} />
    </QueryClientProvider>,
  );
  return { onCreated, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const pause = () => act(() => vi.advanceTimersByTimeAsync(300));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('CreateProjectForm key field', () => {
  it('fills the key from the name and marks it as free', async () => {
    server.use(projectKeysAre());
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await pause();

    expect(screen.getByLabelText('Ключ')).toHaveValue('TKT');
    expect(await screen.findByText('Ключ свободен')).toBeInTheDocument();
  });

  it('says the key is taken, offers TKTA and puts it into the field on click', async () => {
    server.use(projectKeysAre({ TKT: 'TKTA' }));
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await pause();

    expect(await screen.findByText('Ключ TKT занят')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Использовать TKTA' }));
    expect(screen.getByLabelText('Ключ')).toHaveValue('TKTA');
  });

  it('turns the typed key into capitals and keeps it when the name changes', async () => {
    server.use(projectKeysAre());
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await user.clear(screen.getByLabelText('Ключ'));
    await user.type(screen.getByLabelText('Ключ'), 'core');
    expect(screen.getByLabelText('Ключ')).toHaveValue('CORE');

    await user.type(screen.getByLabelText('Название'), ' Web');
    expect(screen.getByLabelText('Ключ')).toHaveValue('CORE');
  });
});

describe('CreateProjectForm submit', () => {
  it('shows the error of an empty name and sends no request', async () => {
    const created: CreateProjectRequest[] = [];
    server.use(
      projectKeysAre(),
      projectIsCreated((body) => created.push(body)),
    );
    const { user, onCreated } = setup();
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Введите название')).toBeInTheDocument();
    expect(created).toEqual([]);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('sends the project and reports it', async () => {
    const created: CreateProjectRequest[] = [];
    server.use(
      projectKeysAre(),
      projectIsCreated((body) => created.push(body)),
    );
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(created).toEqual([{ name: 'Takt', key: 'TKT', defaultSprintDays: 14 }]);
  });

  it('shows «Ключ занят» in the key field when the key was taken meanwhile', async () => {
    server.use(projectKeysAre(), projectCreationFails(409, 'PROJECT_KEY_TAKEN'));
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await pause();
    expect(await screen.findByText('Ключ свободен')).toBeInTheDocument();
    server.use(projectKeysAre({ TKT: 'TKTA' }));
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Ключ TKT занят')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Использовать TKTA' })).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
