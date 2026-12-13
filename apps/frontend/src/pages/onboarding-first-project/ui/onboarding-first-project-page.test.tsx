import type { CreateProjectRequest } from '@takt/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { backlogIs } from '@/test/issues';
import { projectIsCreated, projectKeysAre } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ id: '6f1c2a52-6a0e-4a3b-9d61-0000000000aa', slug: 'acme' });

function useApi() {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    projectKeysAre(),
    backlogIs([]),
  );
}

describe('OnboardingFirstProjectPage', () => {
  it('shows the step title and the project form after a reload', async () => {
    useApi();
    renderWithProviders('/onboarding/new/acme/project');
    expect(await screen.findByText('Шаг 3 из 3. Первый проект')).toBeInTheDocument();
    expect(screen.getByText('Проект объединяет бэклог и спринты команды')).toBeInTheDocument();
    expect(screen.getByLabelText('Название')).toBeInTheDocument();
  });

  it('creates the project and opens its backlog', async () => {
    const created: CreateProjectRequest[] = [];
    useApi();
    server.use(projectIsCreated((body) => created.push(body)));
    const { router } = renderWithProviders('/onboarding/new/acme/project');
    await userEvent.type(await screen.findByLabelText('Название'), 'Takt');
    await userEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
    expect(created).toHaveLength(1);
  });

  it('skips the step without creating a project', async () => {
    let requested = false;
    useApi();
    server.use(
      projectIsCreated(() => {
        requested = true;
      }),
    );
    const { router } = renderWithProviders('/onboarding/new/acme/project');
    await userEvent.click(await screen.findByRole('button', { name: 'Пропустить' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
    expect(requested).toBe(false);
  });
});
