import type { Sprint } from '@takt/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createQueryClient } from '@/app/query-client';
import { backlogIs, boardSprintIs, labelsAre, makeSprint } from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { sprintPulseIs } from '@/test/pulse';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import {
  makeSprintHistoryItem,
  makeSprintOverview,
  sprintDefaultsAre,
  sprintHistoryIs,
  sprintIsCompleted,
  sprintOverviewIs,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const first = makeSprintHistoryItem({ number: 1 });

/** A signed in lead on the project `TKT` with `sprint` as the active sprint. */
function signedIn(sprint: Sprint) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    projectMembersAre([]),
    labelsAre([]),
    backlogIs([]),
    boardSprintIs(sprint),
    sprintDefaultsAre({ number: 3, startDate: '2027-02-01', endDate: '2027-02-14' }),
    sprintOverviewIs({ ...makeSprintOverview(), sprint }),
    sprintHistoryIs([first]),
    sprintPulseIs(),
  );
}

/** Opens the history with the client of the app, which keeps data fresh for a while. */
const openHistory = () =>
  renderWithProviders('/o/acme/p/TKT/sprints', { queryClient: createQueryClient() });

async function historyRows() {
  const list = await screen.findByRole('list', { name: 'История спринтов' });
  return within(list).getAllByRole('listitem');
}

describe('Sprint history after a completion', () => {
  it('shows the completed sprint in a history that was opened before', async () => {
    const sprint = makeSprint({ name: 'Спринт 2', number: 2, status: 'active' });
    signedIn(sprint);
    server.use(
      sprintIsCompleted(sprint, () => {
        const completed = { ...sprint, status: 'completed' as const };
        server.use(
          boardSprintIs(null),
          sprintOverviewIs({ ...makeSprintOverview(), sprint: completed, progress: null }),
          sprintHistoryIs([
            makeSprintHistoryItem({ number: 2 }, 5, { score: 76, zone: 'skip' }),
            first,
          ]),
        );
      }),
    );
    const { router } = openHistory();
    expect(await historyRows()).toHaveLength(1);

    await act(() => router.navigate('/o/acme/p/TKT/sprints/2'));
    await userEvent.click(await screen.findByRole('button', { name: 'Завершить спринт' }));
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 2»' });
    const submit = within(dialog).getByRole('button', { name: 'Завершить спринт' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await screen.findByText('Завершён');
    await userEvent.click(screen.getByRole('link', { name: 'История спринтов' }));

    await waitFor(async () => expect(await historyRows()).toHaveLength(2));
    const [top, bottom] = await historyRows();
    expect(top).toHaveTextContent('Спринт 2');
    expect(top).toHaveTextContent('Пульс: 76 из 100 · Сбивка');
    expect(bottom).toHaveTextContent('Спринт 1');
  });

  it('shows a sprint that another member completed when the history is opened again', async () => {
    signedIn(makeSprint({ name: 'Спринт 2', number: 2, status: 'active' }));
    const { router } = openHistory();
    expect(await historyRows()).toHaveLength(1);

    await act(() => router.navigate('/o/acme/p/TKT/sprints/2'));
    await screen.findByRole('link', { name: 'История спринтов' });
    // Nothing in this app completed the sprint, so nothing invalidates the cache.
    server.use(sprintHistoryIs([makeSprintHistoryItem({ number: 2 }), first]));
    await userEvent.click(screen.getByRole('link', { name: 'История спринтов' }));

    await waitFor(async () => expect(await historyRows()).toHaveLength(2));
    expect((await historyRows())[0]).toHaveTextContent('Спринт 2');
  });
});
