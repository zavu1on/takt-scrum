import type { ProjectSummary } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { projectsQuery } from '@/entities/project';
import { ThemeProvider } from '@/shared/lib/theme';
import { favoriteAccepted, favoriteFails, makeProject, projectsAre } from '@/test/projects';
import { server } from '@/test/server';
import { FavoriteToggle } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';

function Harness() {
  const { data } = useQuery(projectsQuery(ORG_ID));
  return (
    <ul>
      {data?.map((project) => (
        <li key={project.id}>
          {project.name}
          <FavoriteToggle organizationId={ORG_ID} project={project} />
        </li>
      ))}
    </ul>
  );
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return userEvent.setup();
}

/** A server that remembers the marks: the refetch after the mutation must agree with the star. */
function statefulServer(
  list: ProjectSummary[],
  onChange: (key: string, isFavorite: boolean) => void,
) {
  let current = list;
  server.use(
    http.get('*/api/organizations/:orgId/projects', () => HttpResponse.json(current)),
    ...favoriteAccepted((key, isFavorite) => {
      current = current.map((project) =>
        project.key === key ? { ...project, isFavorite } : project,
      );
      onChange(key, isFavorite);
    }),
  );
}

describe('FavoriteToggle', () => {
  it('presses the star at once and tells the server', async () => {
    const changes: [string, boolean][] = [];
    statefulServer([makeProject({ key: 'TKT', name: 'Takt' })], (key, isFavorite) =>
      changes.push([key, isFavorite]),
    );
    const user = setup();
    const star = await screen.findByRole('button', { name: 'Добавить в избранное' });
    expect(star).toHaveAttribute('aria-pressed', 'false');

    await user.click(star);
    expect(
      await screen.findByRole('button', { name: 'Убрать из избранного', pressed: true }),
    ).toBeInTheDocument();
    await waitFor(() => expect(changes).toEqual([['TKT', true]]));
  });

  it('removes the mark with a second press', async () => {
    const changes: [string, boolean][] = [];
    statefulServer(
      [makeProject({ key: 'TKT', name: 'Takt', isFavorite: true })],
      (key, isFavorite) => changes.push([key, isFavorite]),
    );
    const user = setup();
    await user.click(await screen.findByRole('button', { name: 'Убрать из избранного' }));
    expect(
      await screen.findByRole('button', { name: 'Добавить в избранное', pressed: false }),
    ).toBeInTheDocument();
    await waitFor(() => expect(changes).toEqual([['TKT', false]]));
  });

  it('takes the mark back when the server refuses', async () => {
    server.use(projectsAre([makeProject({ key: 'TKT', name: 'Takt' })]), ...favoriteFails());
    const user = setup();
    await user.click(await screen.findByRole('button', { name: 'Добавить в избранное' }));
    expect(
      await screen.findByRole('button', { name: 'Добавить в избранное', pressed: false }),
    ).toBeInTheDocument();
  });
});
