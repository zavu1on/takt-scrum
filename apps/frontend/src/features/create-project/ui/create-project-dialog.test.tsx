import type { CreateProjectRequest } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { useState } from 'react';
import { organizationKeys } from '@/entities/organization';
import { projectCreationFails, projectIsCreated, projectKeysAre } from '@/test/projects';
import { ThemeProvider } from '@/shared/lib/theme';
import { Toaster } from '@/shared/ui/sonner';
import { server } from '@/test/server';
import { CreateProjectDialog } from '../index';

const ORGANIZATION = { id: '6f1c2a52-6a0e-4a3b-9d61-000000000001', slug: 'acme' };

function Location() {
  return <p data-testid="location">{useLocation().pathname}</p>;
}

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Location />
      <Toaster />
      <button type="button" onClick={() => setOpen(true)}>
        reopen
      </button>
      <CreateProjectDialog organization={ORGANIZATION} open={open} onOpenChange={setOpen} />
    </>
  );
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/o/acme']}>
          <Routes>
            <Route path="*" element={<Harness />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { invalidate, user: userEvent.setup() };
}

describe('CreateProjectDialog', () => {
  it('creates the project, closes and opens its backlog', async () => {
    const created: CreateProjectRequest[] = [];
    server.use(
      projectKeysAre(),
      projectIsCreated((body) => created.push(body)),
    );
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/o/acme/p/TKT/backlog'),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(created).toHaveLength(1);
  });

  it('closes on Esc and sends no request', async () => {
    const created: CreateProjectRequest[] = [];
    server.use(
      projectKeysAre(),
      projectIsCreated((body) => created.push(body)),
    );
    const { user } = setup();
    expect(screen.getByRole('dialog', { name: 'Новый проект' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(created).toEqual([]);
    expect(screen.getByTestId('location')).toHaveTextContent('/o/acme');
  });

  it('closes with a toast and refreshes the organization when the right was taken away', async () => {
    server.use(projectKeysAre(), projectCreationFails(403, 'PROJECT_CREATION_FORBIDDEN'));
    const { user, invalidate } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Недостаточно прав для создания проекта')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: organizationKeys.detail(ORGANIZATION.id),
    });
  });

  it('asks again whether the key is free after a project was created with it', async () => {
    // Once the project exists, the server answers that its key is taken.
    server.use(
      projectKeysAre(),
      projectIsCreated(() => server.use(projectKeysAre({ TKT: 'TKTA' }))),
    );
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Takt');
    expect(await screen.findByText('Ключ свободен')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Создать' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'reopen', hidden: true }));
    await user.type(await screen.findByLabelText('Название'), 'Takt');

    expect(await screen.findByText('Ключ TKT занят')).toBeInTheDocument();
  });
});
