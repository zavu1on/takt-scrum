import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogFails,
  backlogIs,
  backlogSectionsAre,
  issueIsMoved,
  labelsAre,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeSprintOverview, sprintDefaultsAre, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { moveIssue } from '@/entities/issue';
import type { BacklogResponse, ProjectAccess } from '@takt/contracts';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const DEVELOPER: ProjectAccess = {
  role: 'member',
  scrumRole: 'developer',
  permissions: ['view', 'rank_backlog'],
};
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

function signedIn(access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    projectMembersAre([]),
    labelsAre([]),
  );
}

const backlogSection: BacklogResponse['sections'][number] = { kind: 'backlog', issues: [] };

const createButton = () => screen.queryByRole('button', { name: 'Создать спринт' });

/** A backlog request that gets no answer. */
const backlogHangs = () =>
  http.get('*/api/organizations/:orgId/projects/:key/backlog', async () => {
    await delay('infinite');
    return HttpResponse.error();
  });

describe('PlannedSprintSections', () => {
  it('shows an empty planned sprint with its dates, totals and empty text', async () => {
    signedIn();
    server.use(
      backlogSectionsAre([
        makeSprintSection(
          makeSprint({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' }),
        ),
        backlogSection,
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    const sprint = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(sprint).toHaveTextContent('4–17 янв.');
    expect(sprint).toHaveTextContent('0 задач · 0 SP');
    expect(sprint).toHaveTextContent('В спринте пока нет задач');
  });

  it('keeps a long name without spaces whole in the heading', async () => {
    const name = 'Ш'.repeat(64);
    signedIn();
    server.use(backlogSectionsAre([makeSprintSection(makeSprint({ name })), backlogSection]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    const sprint = await screen.findByRole('region', { name: new RegExp(name) });
    expect(within(sprint).getByRole('heading', { level: 2 })).toHaveTextContent(name);
  });

  it('lists the sections in the order of the response', async () => {
    signedIn();
    server.use(
      backlogSectionsAre([
        makeSprintSection(
          makeSprint({ name: 'Спринт 2', startDate: '2027-01-04', endDate: '2027-01-17' }),
        ),
        makeSprintSection(
          makeSprint({ name: 'Спринт 1', startDate: '2027-01-18', endDate: '2027-01-31' }),
        ),
        backlogSection,
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    await screen.findByRole('region', { name: /Спринт 1/ });
    const names = screen
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-labelledby'));
    const headings = names.map((id) => document.getElementById(id ?? '')?.textContent ?? '');
    const order = headings.filter((text) => /Спринт|Бэклог/.test(text));
    expect(order[0]).toContain('Спринт 2');
    expect(order[1]).toContain('Спринт 1');
    expect(order[2]).toContain('Бэклог');
  });

  it('shows no sprint section in a project without sprints', async () => {
    signedIn();
    server.use(backlogIs([]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    await screen.findByRole('region', { name: 'Бэклог' });
    expect(screen.queryByRole('button', { name: /Спринт/ })).not.toBeInTheDocument();
  });

  it('shows the sections to a viewer without the create button', async () => {
    signedIn(VIEWER);
    server.use(
      backlogSectionsAre([makeSprintSection(makeSprint({ name: 'Спринт 1' })), backlogSection]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByRole('region', { name: /Спринт 1/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать спринт' })).not.toBeInTheDocument();
  });

  describe('when the backlog cannot be loaded', () => {
    it('keeps the create button for a user who manages sprints', async () => {
      signedIn();
      server.use(backlogFails());
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('button', { name: 'Повторить' });

      expect(await screen.findByRole('button', { name: 'Создать спринт' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Страница спринта/ })).not.toBeInTheDocument();
    });

    it('keeps the create button while the retry is in flight', async () => {
      signedIn();
      server.use(backlogFails());
      renderWithProviders('/o/acme/p/TKT/backlog');
      const retry = await screen.findByRole('button', { name: 'Повторить' });
      await screen.findByRole('button', { name: 'Создать спринт' });
      server.use(backlogHangs());

      await userEvent.click(retry);

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument(),
      );
      expect(createButton()).toBeInTheDocument();
    });

    it('keeps the open dialog and its text while the window focus refetches', async () => {
      signedIn();
      server.use(
        backlogFails(),
        sprintDefaultsAre({ number: 1, startDate: '2027-01-04', endDate: '2027-01-17' }),
      );
      const { queryClient } = renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('button', { name: 'Повторить' });
      await userEvent.click(await screen.findByRole('button', { name: 'Создать спринт' }));
      const name = await screen.findByLabelText('Название');
      await userEvent.clear(name);
      await userEvent.type(name, 'Релиз 1.0');
      server.use(backlogHangs());

      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await waitFor(() => expect(queryClient.isFetching()).toBeGreaterThan(0));

      expect(screen.getByRole('dialog', { name: 'Новый спринт' })).toBeInTheDocument();
      expect(screen.getByLabelText('Название')).toHaveValue('Релиз 1.0');
      focusManager.setFocused(undefined);
    });

    it('shows no create button to a user without the permission', async () => {
      signedIn(DEVELOPER);
      server.use(backlogFails());
      const { queryClient } = renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('button', { name: 'Повторить' });
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));

      expect(createButton()).not.toBeInTheDocument();
    });

    it('shows no create button while the first load is in flight', async () => {
      signedIn();
      server.use(backlogHangs());
      const { queryClient } = renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('region', { name: 'Бэклог' });
      // Only the backlog request is left, so the permissions of the project are already known.
      await waitFor(() => expect(queryClient.isFetching()).toBe(1));

      expect(createButton()).not.toBeInTheDocument();
    });
  });

  describe('rows, totals and velocity', () => {
    const sprintWith = (
      issues: ReturnType<typeof makeIssue>[],
      velocity: number | null = null,
      velocitySprints?: number,
    ) => {
      signedIn();
      server.use(
        backlogSectionsAre(
          [makeSprintSection(makeSprint({ name: 'Спринт 1' }), issues), backlogSection],
          velocity,
          velocitySprints,
        ),
      );
    };
    const sprint = () => screen.findByRole('region', { name: /Спринт 1/ });
    const rowsOf = (region: HTMLElement) =>
      within(within(region).getByRole('list')).getAllByRole('listitem');
    const warning = 'Оценка спринта превышает среднюю velocity на 20% и больше';

    it('lists the issues of the sprint with the totals', async () => {
      sprintWith([
        makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', type: 'story', title: 'Онбординг', storyPoints: 3 }),
      ]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(rowsOf(region).map((row) => row.textContent)).toEqual([
        expect.stringMatching(/TKT-1.*Падает вход.*5/),
        expect.stringMatching(/TKT-2.*Онбординг.*3/),
      ]);
      expect(region).toHaveTextContent('2 задачи · 8 SP');
      expect(screen.getByRole('region', { name: 'Бэклог' })).not.toHaveTextContent('TKT-1');
    });

    it('shows the rounded velocity of the project in the header', async () => {
      sprintWith([makeIssue({ storyPoints: 3 }), makeIssue({ storyPoints: 5 })], 62 / 3);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(region).toHaveTextContent('2 задачи · 8 SP');
      expect(region).toHaveTextContent('Velocity за 3 спринта: 21 SP');
      expect(screen.getByRole('region', { name: 'Бэклог' })).not.toHaveTextContent('Velocity');
    });

    it('names the only completed sprint in the velocity', async () => {
      sprintWith([makeIssue({ storyPoints: 3 })], 5, 1);
      renderWithProviders('/o/acme/p/TKT/backlog');
      expect(await sprint()).toHaveTextContent('Velocity за 1 спринт: 5 SP');
    });

    it('shows neither the velocity nor the warning without a velocity', async () => {
      sprintWith([makeIssue({ storyPoints: 21 }), makeIssue({ storyPoints: 21 })]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(region).not.toHaveTextContent('Velocity');
      expect(within(region).queryByText(warning)).not.toBeInTheDocument();
    });

    it('warns at 120% of the velocity', async () => {
      sprintWith([makeIssue({ storyPoints: 21 }), makeIssue({ storyPoints: 3 })], 20);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(region).toHaveTextContent('24 SP');
      expect(within(region).getByText(warning).closest('[role="status"]')).not.toBeNull();
    });

    it('does not warn below 120% of the velocity', async () => {
      sprintWith([makeIssue({ storyPoints: 21 }), makeIssue({ storyPoints: 2 })], 20);
      renderWithProviders('/o/acme/p/TKT/backlog');
      expect(within(await sprint()).queryByText(warning)).not.toBeInTheDocument();
    });

    it('shows a zero velocity without a warning for an empty sprint', async () => {
      sprintWith([], 0, 1);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(region).toHaveTextContent('Velocity за 1 спринт: 0 SP');
      expect(within(region).queryByText(warning)).not.toBeInTheDocument();
    });

    it('warns when an issue moved into the sprint reaches the threshold', async () => {
      signedIn();
      const planned = [makeIssue({ key: 'TKT-1', storyPoints: 21 })];
      const rest = [makeIssue({ key: 'TKT-2', storyPoints: 3 })];
      server.use(
        backlogSectionsAre(
          [
            makeSprintSection(makeSprint({ name: 'Спринт 1' }), planned),
            { kind: 'backlog', issues: rest },
          ],
          20,
        ),
        issueIsMoved(() => void planned.push(...rest.splice(0, 1))),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(within(region).queryByText(warning)).not.toBeInTheDocument();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Действия с задачей TKT-2' }),
      );
      await userEvent.click(
        await screen.findByRole('menuitem', { name: 'Переместить в «Спринт 1»' }),
      );
      await waitFor(() => expect(region).toHaveTextContent('24 SP'));
      expect(within(region).getByText(warning)).toBeInTheDocument();
      expect(rowsOf(region)).toHaveLength(2);
    });

    it.each([
      [1, 'Velocity over 1 sprint: 20 SP'],
      [3, 'Velocity over 3 sprints: 20 SP'],
    ])('names %i completed sprints and warns in English', async (count, text) => {
      sprintWith([makeIssue({ storyPoints: 21 }), makeIssue({ storyPoints: 3 })], 20, count);
      server.use(meAs(makeUser({ locale: 'en' })));
      renderWithProviders('/o/acme/p/TKT/backlog', { locale: 'en' });
      const region = await sprint();
      expect(region).toHaveTextContent(text);
      expect(
        within(region).getByText('The sprint estimate is 20% or more above the average velocity'),
      ).toBeInTheDocument();
    });

    it('drops the warning when an issue goes from the sprint to the backlog', async () => {
      const issues = [
        makeIssue({ key: 'TKT-1', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', storyPoints: 13 }),
        makeIssue({ key: 'TKT-3', storyPoints: 5 }),
        makeIssue({ key: 'TKT-4', storyPoints: 1 }),
      ];
      sprintWith(issues, 20);
      // The server list follows the move: the issue leaves the sprint.
      server.use(issueIsMoved(() => void issues.splice(0, 1)));
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await sprint();
      expect(within(region).getByText(warning)).toBeInTheDocument();
      await userEvent.click(
        await within(region).findByRole('button', { name: 'Действия с задачей TKT-1' }),
      );
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Переместить в бэклог' }));
      await waitFor(() => expect(region).toHaveTextContent('19 SP'));
      expect(within(region).queryByText(warning)).not.toBeInTheDocument();
    });
  });

  describe('filters in the address', () => {
    function filteredSprint(issues: ReturnType<typeof makeIssue>[], url: string) {
      signedIn();
      const moves: { issueId: string; afterIssueId: string | null }[] = [];
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
          HttpResponse.json({
            sections: [makeSprintSection(sprintOne, issues), backlogSection],
            velocity: 20,
            velocitySprints: 3,
          } satisfies BacklogResponse),
        ),
        issueIsMoved((issueId, request) => {
          moves.push({ issueId, afterIssueId: request.afterIssueId });
          issues.splice(0, issues.length, ...moveIssue(issues, issueId, request.afterIssueId));
        }),
      );
      renderWithProviders(url);
      return moves;
    }
    const sprintOne = makeSprint({ name: 'Спринт 1' });
    const keys = (region: HTMLElement) =>
      within(region)
        .queryAllByRole('listitem')
        .map((row) => /TKT-\d+/.exec(row.textContent ?? '')?.[0]);

    it('shows only the issues that fit the type and counts them', async () => {
      filteredSprint(
        [
          makeIssue({ key: 'TKT-1', type: 'bug', storyPoints: 5 }),
          makeIssue({ key: 'TKT-2', type: 'story', storyPoints: 21 }),
        ],
        '/o/acme/p/TKT/backlog?type=bug',
      );
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await waitFor(() => expect(keys(region)).toEqual(['TKT-1']));
      expect(region).toHaveTextContent('1 из 2 задач · 5 SP');
      expect(within(region).getByText(/Оценка спринта превышает/)).toBeInTheDocument();
    });

    it('finds issues by the search text', async () => {
      filteredSprint(
        [
          makeIssue({ key: 'TKT-1', title: 'Падает вход' }),
          makeIssue({ key: 'TKT-2', title: 'Онбординг' }),
        ],
        `/o/acme/p/TKT/backlog?q=${encodeURIComponent('вход')}`,
      );
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await waitFor(() => expect(keys(region)).toEqual(['TKT-1']));
    });

    it('says that no issue of the sprint fits the filters', async () => {
      filteredSprint(
        [makeIssue({ key: 'TKT-1', type: 'story' })],
        '/o/acme/p/TKT/backlog?type=bug',
      );
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      expect(
        await within(region).findByText('Нет задач по выбранным фильтрам'),
      ).toBeInTheDocument();
    });

    it('moves an issue over a hidden one with Alt+ArrowUp', async () => {
      const issues = [
        makeIssue({ key: 'TKT-1', type: 'bug' }),
        makeIssue({ key: 'TKT-2', type: 'story' }),
        makeIssue({ key: 'TKT-3', type: 'bug' }),
      ];
      const moves = filteredSprint(issues, '/o/acme/p/TKT/backlog?type=bug');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await waitFor(() => expect(keys(region)).toEqual(['TKT-1', 'TKT-3']));
      const row = within(region).getAllByRole('listitem')[1]!;
      row.focus();
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]!.afterIssueId).toBeNull();
      expect(issues.map(({ key }) => key)).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
    });
  });

  describe('start button', () => {
    const activeSection = () =>
      makeSprintSection(makeSprint({ name: 'Спринт 1', status: 'active' }), [makeIssue()]);

    it('shows an enabled button to a Lead in a sprint with issues', async () => {
      signedIn();
      server.use(
        backlogSectionsAre([
          makeSprintSection(makeSprint({ name: 'Спринт 1' }), [makeIssue()]),
          backlogSection,
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      expect(within(region).getByRole('button', { name: 'Начать спринт' })).toBeEnabled();
    });

    it.each([
      ['a Developer', DEVELOPER],
      ['a Viewer', VIEWER],
    ])('does not show the button to %s', async (_name, access) => {
      signedIn(access);
      server.use(
        backlogSectionsAre([
          makeSprintSection(makeSprint({ name: 'Спринт 1' }), [makeIssue()]),
          backlogSection,
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      expect(within(region).queryByRole('button', { name: 'Начать спринт' })).toBeNull();
    });

    it('disables the button with a reason while another sprint is active', async () => {
      signedIn();
      server.use(
        backlogSectionsAre([
          activeSection(),
          makeSprintSection(makeSprint({ name: 'Спринт 2' }), [makeIssue()]),
          backlogSection,
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 2/ });
      const button = within(region).getByRole('button', { name: 'Начать спринт' });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('В проекте уже идёт спринт');
      expect(region).toHaveTextContent('В проекте уже идёт спринт');
    });

    it('does not render the active sprint among the planned sections', async () => {
      signedIn();
      server.use(backlogSectionsAre([activeSection(), backlogSection]));
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('region', { name: 'Бэклог' });
      expect(screen.queryByRole('region', { name: /Спринт 1/ })).not.toBeInTheDocument();
    });

    it('disables the button of an empty sprint and enables it after an issue moves in', async () => {
      signedIn();
      const moved = makeIssue({ key: 'TKT-1', title: 'Перенесу' });
      const sprint = makeSprint({ name: 'Спринт 1' });
      let inSprint = false;
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
          HttpResponse.json({
            sections: [
              makeSprintSection(sprint, inSprint ? [moved] : []),
              { kind: 'backlog', issues: inSprint ? [] : [moved] },
            ],
            velocity: null,
            velocitySprints: 0,
          } satisfies BacklogResponse),
        ),
        issueIsMoved(() => {
          inSprint = true;
        }),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      const button = within(region).getByRole('button', { name: 'Начать спринт' });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('Добавьте задачи в спринт');

      const backlogRegion = await screen.findByRole('region', { name: 'Бэклог' });
      await userEvent.click(
        await within(backlogRegion).findByRole('button', { name: 'Действия с задачей TKT-1' }),
      );
      await userEvent.click(await screen.findByRole('menuitem', { name: /Спринт 1/ }));
      await waitFor(() =>
        expect(within(region).getByRole('button', { name: 'Начать спринт' })).toBeEnabled(),
      );
      expect(region).not.toHaveTextContent('Добавьте задачи в спринт');
    });
  });

  describe('collapsing', () => {
    async function open() {
      signedIn();
      server.use(
        backlogSectionsAre([makeSprintSection(makeSprint({ name: 'Спринт 1' })), backlogSection]),
      );
      const { unmount } = renderWithProviders('/o/acme/p/TKT/backlog');
      return { header: await screen.findByRole('button', { name: /Спринт 1/ }), unmount };
    }

    it('starts expanded', async () => {
      const { header } = await open();
      expect(header).toHaveAttribute('aria-expanded', 'true');
    });

    it('collapses by a click on the header and keeps the totals', async () => {
      const { header } = await open();
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'false');
      // `inert` is what hides the collapsed content from the keyboard and assistive technology.
      expect(screen.getByText('В спринте пока нет задач').closest('[inert]')).not.toBeNull();
      expect(
        within(screen.getByRole('region', { name: /Спринт 1/ })).getByText('0 задач · 0 SP'),
      ).toBeVisible();
    });

    it('expands again by a second click', async () => {
      const { header } = await open();
      await userEvent.click(header);
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('В спринте пока нет задач').closest('[inert]')).toBeNull();
    });

    it('is expanded after a render again', async () => {
      const { header, unmount } = await open();
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'false');
      unmount();
      const again = await open();
      expect(again.header).toHaveAttribute('aria-expanded', 'true');
    });
  });

  it('opens the page of the sprint from the «Страница спринта» link of its section', async () => {
    signedIn();
    const sprint = makeSprint({ name: 'Спринт 2', number: 2 });
    server.use(
      backlogSectionsAre([makeSprintSection(sprint), backlogSection]),
      sprintOverviewIs({ ...makeSprintOverview(), sprint }),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');

    await userEvent.click(await screen.findByRole('link', { name: 'Страница спринта «Спринт 2»' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/2');
  });

  it('collapses on the name of the section and keeps the link to the sprint page', async () => {
    signedIn();
    server.use(
      backlogSectionsAre([
        makeSprintSection(makeSprint({ name: 'Спринт 2', number: 2 })),
        backlogSection,
      ]),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    const sprint = await screen.findByRole('region', { name: /Спринт 2/ });
    const toggle = within(sprint).getByRole('button', { name: /Спринт 2/ });

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(within(sprint).getByRole('link', { name: 'Страница спринта «Спринт 2»' })).toBeVisible();
  });
});
