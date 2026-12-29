import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http } from 'msw';
import type { ProjectAccess, Sprint } from '@takt/contracts';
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
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { makeRetro, makeRetroCard, retroFails, retroIs } from '@/test/retro';
import { server } from '@/test/server';
import { makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn(retro = makeRetro(), access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    retroIs(retro),
  );
}

const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };
const RETRO_URL = '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/retro';

function completedSprint(number: number, status: Sprint['status'] = 'completed') {
  const overview = makeSprintOverview();
  return {
    ...overview,
    sprint: { ...overview.sprint, number, name: `Спринт ${number}`, status },
  };
}

const open = (number: number | string = 1) =>
  renderWithProviders(`/o/acme/p/TKT/sprints/${number}/retro`);

const title = () => screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' });

const column = (name: string) => screen.getByRole('region', { name });

const cardTexts = (name: string) =>
  within(column(name))
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

describe('ProjectRetroPage', () => {
  it('shows three columns with their cards in the order of the server and their number', async () => {
    signedIn(
      makeRetro({
        cards: [makeRetroCard({ text: 'Мало тестов' }), makeRetroCard({ text: 'Долгие сборки' })],
      }),
    );
    open();
    await title();

    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Sprint Replay',
      'Что было хорошо',
      'Что мешало',
      'Что попробуем',
    ]);
    const wrong = cardTexts('Что мешало');
    expect(wrong).toHaveLength(2);
    expect(wrong[0]).toContain('Мало тестов');
    expect(wrong[1]).toContain('Долгие сборки');
    expect(within(column('Что мешало')).getByText('2')).toBeInTheDocument();
    for (const empty of ['Что было хорошо', 'Что попробуем']) {
      expect(within(column(empty)).getByText('Карточек пока нет')).toBeInTheDocument();
      expect(within(column(empty)).getByText('0')).toBeInTheDocument();
    }
  });

  it('leads from the board back to the page of the sprint', async () => {
    signedIn();
    server.use(sprintOverviewIs(completedSprint(1)));
    const { router } = open();
    await title();

    await userEvent.click(screen.getByRole('link', { name: 'Страница спринта' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
  });

  it('has neither fields nor actions for a Viewer', async () => {
    signedIn(
      makeRetro({
        cards: [makeRetroCard(), makeRetroCard({ column: 'try_next', text: 'Кэш сборки' })],
      }),
      VIEWER,
    );
    open();
    await title();

    expect(screen.getByText('Долгие сборки')).toBeInTheDocument();
    expect(screen.getByText('Кэш сборки')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /карточк/i })).not.toBeInTheDocument();
    for (const name of ['Добавить', 'Изменить', 'Удалить']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    for (const name of ['Что было хорошо', 'Что мешало', 'Что попробуем']) {
      expect(within(column(name)).queryByRole('textbox')).not.toBeInTheDocument();
      expect(within(column(name)).queryByRole('button')).not.toBeInTheDocument();
    }
  });

  it('shows a skeleton while the retro loads', async () => {
    signedIn();
    server.use(http.get(RETRO_URL, () => delay('infinite')));
    const { container } = open();

    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('offers to retry after a failed load and then shows the board', async () => {
    signedIn();
    server.use(retroFails(500));
    open();
    await screen.findByText('Не удалось загрузить ретро');

    server.use(retroIs());
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    await title();
    expect(screen.queryByText('Не удалось загрузить ретро')).not.toBeInTheDocument();
    expect(column('Что мешало')).toBeInTheDocument();
  });

  it('explains that the retro of an active sprint opens later and leads to the sprint', async () => {
    signedIn();
    server.use(
      retroFails(409, 'SPRINT_NOT_COMPLETED'),
      sprintOverviewIs(completedSprint(2, 'active')),
    );
    const { router } = open(2);
    await screen.findByText('Ретро откроется после завершения спринта');

    await userEvent.click(screen.getByRole('link', { name: 'Страница спринта' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/2');
    expect(await screen.findByRole('heading', { level: 2, name: 'Спринт 2' })).toBeInTheDocument();
  });

  it.each(['99', 'abc'])(
    'says that there is no sprint %s and leads to the backlog',
    async (number) => {
      signedIn();
      server.use(retroFails(404, 'SPRINT_NOT_FOUND'));
      open(number);

      expect(await screen.findByRole('heading', { name: 'Спринт не найден' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'К бэклогу' })).toHaveAttribute(
        'href',
        '/o/acme/p/TKT/backlog',
      );
    },
  );

  it('keeps the line breaks of a text and does not read its markup', async () => {
    signedIn(makeRetro({ cards: [makeRetroCard({ text: 'Сборка:\n<b>40 минут</b>' })] }));
    open();
    await title();

    const text = screen.getByText(/Сборка:/);
    expect(text.textContent).toBe('Сборка:\n<b>40 минут</b>');
    expect(text.querySelector('b')).toBeNull();
    // jsdom has no layout, so only the class tells that the line break is visible.
    expect(text).toHaveClass('whitespace-pre-wrap', 'wrap-anywhere');
  });

  it('names the author of a card and marks a former member', async () => {
    const vera = { userId: 'user-2', name: 'Вера', avatarUrl: null, formerMember: true };
    signedIn(makeRetro({ cards: [makeRetroCard({ author: vera })] }));
    open();
    await title();

    const card = within(column('Что мешало')).getByRole('listitem');
    expect(within(card).getByText('Вера')).toBeInTheDocument();
    expect(within(card).getByText('бывший участник')).toBeInTheDocument();
  });

  it('shows the photo of the author', async () => {
    const author = {
      userId: 'user-2',
      name: 'Вера',
      avatarUrl: 'https://example.com/vera.png',
      formerMember: false,
    };
    signedIn(makeRetro({ cards: [makeRetroCard({ author })] }));
    open();
    await title();

    const card = within(column('Что мешало')).getByRole('listitem');
    expect(card.querySelector('img')).toHaveAttribute('src', author.avatarUrl);
  });

  it('names a deleted author «Удалённый пользователь»', async () => {
    signedIn(makeRetro({ cards: [makeRetroCard({ author: null })] }));
    open();
    await title();

    expect(screen.getByText('Удалённый пользователь')).toBeInTheDocument();
    expect(screen.queryByText('бывший участник')).not.toBeInTheDocument();
  });
});
