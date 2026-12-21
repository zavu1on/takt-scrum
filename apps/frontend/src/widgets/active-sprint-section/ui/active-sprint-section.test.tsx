import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { IssueDragProvider } from '@/features/rank-issue';
import {
  backlogSectionsAre,
  labelsAre,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { projectMembersAre } from '@/test/projects';
import { server } from '@/test/server';
import { ActiveSprintSection } from './active-sprint-section';

const ORG = '11111111-1111-4111-8111-111111111111';

function renderSection(canRank = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <IssueDragProvider organizationId={ORG} projectKey="TKT">
          <ActiveSprintSection organizationId={ORG} projectKey="TKT" canRank={canRank} />
        </IssueDragProvider>
      ),
    },
  ]);
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function backlogWithActive(velocity: number | null = null) {
  const active = makeSprint({
    name: 'Спринт 1',
    status: 'active',
    goal: 'Запустить онбординг',
    committedPoints: 8,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  });
  server.use(
    projectMembersAre([]),
    labelsAre([]),
    backlogSectionsAre(
      [
        makeSprintSection(active, [
          makeIssue({ key: 'TKT-1', storyPoints: 5 }),
          makeIssue({ key: 'TKT-2', storyPoints: 3 }),
        ]),
        makeSprintSection(makeSprint({ name: 'Спринт 2' })),
        { kind: 'backlog', issues: [] },
      ],
      velocity,
    ),
  );
}

describe('ActiveSprintSection', () => {
  it('shows the name, the mark, the dates, the totals, the goal and the rows', async () => {
    backlogWithActive();
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Активный');
    expect(section).toHaveTextContent('4–17 янв.');
    expect(section).toHaveTextContent('2 задачи · 8 SP');
    expect(section).toHaveTextContent('Цель: Запустить онбординг');
    expect(section).toHaveTextContent('TKT-1');
    expect(screen.queryByText('Спринт 2')).toBeNull();
  });

  it('has no start button, velocity and warning even above the velocity', async () => {
    backlogWithActive(5);
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(screen.queryByRole('button', { name: 'Начать спринт' })).toBeNull();
    expect(section).not.toHaveTextContent('Velocity');
    expect(screen.queryByText(/превышает среднюю velocity/)).toBeNull();
  });

  it('collapses and expands with aria-expanded', async () => {
    backlogWithActive();
    renderSection();
    const toggle = await screen.findByRole('button', { name: /Спринт 1/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows rows without the handle and the menu', async () => {
    backlogWithActive();
    renderSection();
    await screen.findByText('TKT-1');
    expect(screen.queryByRole('button', { name: 'Переместить TKT-1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Действия с задачей TKT-1' })).toBeNull();
  });

  it('shows the section with the goal to a user who cannot rank', async () => {
    backlogWithActive();
    renderSection(false);
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Активный');
    expect(section).toHaveTextContent('Цель: Запустить онбординг');
  });

  it('shows nothing when no sprint is active', async () => {
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([makeSprintSection(makeSprint()), { kind: 'backlog', issues: [] }]),
    );
    renderSection();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText('Активный')).toBeNull();
  });
});
