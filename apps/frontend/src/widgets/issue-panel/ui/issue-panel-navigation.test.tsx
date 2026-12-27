import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import { commentsAre } from '@/test/comments';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogIs,
  issueSearchIs,
  issueUpdates,
  makeIssue,
  labelsAre,
  makeIssueDetail,
  type UpdateIssueRequest,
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
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';
import type { IssueCard } from '@/entities/issue';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

/** Answers each card by the case-insensitive key of the address, like the server does. */
const cardsAre = (cards: IssueCard[]) =>
  http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef', ({ params }) => {
    const ref = String(params.issueRef).toUpperCase();
    const card = cards.find((item) => item.key === ref);
    return card
      ? HttpResponse.json(card)
      : HttpResponse.json({ statusCode: 404, error: 'Not Found', message: 'x' }, { status: 404 });
  });

function setup(
  cards: IssueCard[],
  route: string,
  rows = cards.map((card) => makeIssue({ ...card })),
) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    backlogIs(rows),
    cardsAre(cards),
    projectMembersAre([]),
    labelsAre([]),
  );
  return renderWithProviders(route);
}

const rowOf = (key: string) =>
  within(screen.getByRole('list', { name: 'Бэклог' }))
    .getByText(key)
    .closest('li') as HTMLElement;

describe('IssuePanel switching', () => {
  it('closes the open editors and sends nothing when another row is clicked', async () => {
    const first = makeIssueDetail({ key: 'TKT-1', title: 'Первая' });
    const second = makeIssueDetail({ key: 'TKT-2', title: 'Вторая' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(first, (request) => requests.push(request)));
    setup([first, second], '/o/acme/p/TKT/issues/TKT-2');
    const panel = await screen.findByRole('dialog');
    await within(panel).findByRole('heading', { level: 2, name: 'Вторая' });
    const user = userEvent.setup();
    // The card of TKT-2 is now in the cache.
    await user.click(await within(rowOf('TKT-1')).findByText('Первая'));
    await within(panel).findByRole('heading', { level: 2, name: 'Первая' });

    await user.click(within(panel).getByRole('button', { name: 'Первая' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Название' }), ' черновик');
    await user.click(within(panel).getByRole('button', { name: 'Добавьте описание' }));
    await user.click(within(panel).getByRole('textbox', { name: 'Описание' }));
    await user.keyboard('черновик описания');
    await user.click(within(rowOf('TKT-2')).getByText('Вторая'));

    expect(await within(panel).findByRole('heading', { level: 2, name: 'Вторая' })).toBeVisible();
    expect(within(panel).queryByRole('textbox', { name: 'Название' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('textbox', { name: 'Описание' })).not.toBeInTheDocument();
    expect(within(panel).queryByText(/черновик/)).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
});

/** Holds the answer with the card until `release` is called. */
function heldCard(card: IssueCard) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handler = http.get(
    '*/api/organizations/:orgId/projects/:key/issues/:issueRef',
    async () => {
      await released;
      return HttpResponse.json(card);
    },
  );
  return { handler, release };
}

describe('IssuePanel focus', () => {
  // A lower-case key is replaced by the key of the card, which is still the same issue.
  it.each(['TKT-1', 'tkt-1'])(
    'leaves the focus in a field outside %s when its card arrives',
    async (address) => {
      // The header shows the search field only on a wide window.
      onTestFinished(setViewportWidth(1280));
      const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
      const { handler, release } = heldCard(card);
      const { router } = setup([card], `/o/acme/p/TKT/issues/${address}`);
      server.use(handler, commentsAre([]), issueSearchIs([]));
      const panel = await screen.findByRole('dialog');
      const field = await screen.findByRole('combobox', { name: 'Поиск задач' });
      const user = userEvent.setup();
      await user.type(field, 'TKT');

      release();
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1'),
      );
      await waitFor(() => expect(panel).toHaveAttribute('aria-busy', 'false'));
      await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI' });

      expect(field).toHaveFocus();
      await user.keyboard('-2');
      expect(field).toHaveValue('TKT-2');
    },
  );

  it('takes the focus on opening and gives it to the title when the card arrives', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const { handler, release } = heldCard(card);
    setup([card], '/o/acme/p/TKT/issues/TKT-1');
    server.use(handler, commentsAre([]));
    const panel = await screen.findByRole('dialog');
    await waitFor(() => expect(panel).toHaveFocus());

    release();
    const title = await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI' });

    await waitFor(() => expect(title).toHaveFocus());
  });
});

describe('IssuePanel address', () => {
  it('replaces a lower-case key with the key of the card and updates the card and the row', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', storyPoints: 3 });
    const rows = [makeIssue({ ...card })];
    const patched: string[] = [];
    server.use(
      http.patch('*/api/organizations/:orgId/projects/:key/issues/:issueRef', ({ params }) => {
        patched.push(String(params.issueRef));
        card.storyPoints = 5;
        rows[0]!.storyPoints = 5;
        return HttpResponse.json(card);
      }),
    );
    const { router } = setup([card], '/o/acme/p/TKT/issues/tkt-1', rows);
    const panel = await screen.findByRole('dialog');
    await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1'));
    await waitFor(() => expect(panel).toHaveAttribute('aria-busy', 'false'));
    await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI' });
    const user = userEvent.setup();
    const estimateList = () =>
      within(
        within(panel).getByText('Оценка', { selector: 'dt' }).nextElementSibling as HTMLElement,
      ).getByRole('combobox');
    // The router state changes before React renders the new address, so the card can still be
    // replaced by a skeleton here. The list is looked up again until it stays open.
    await waitFor(async () => {
      if (estimateList().getAttribute('aria-expanded') !== 'true') await user.click(estimateList());
      expect(screen.getByRole('option', { name: '5' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('option', { name: '5' }));

    await waitFor(() =>
      expect(
        within(panel).getByText('Оценка', { selector: 'dt' }).nextElementSibling,
      ).toHaveTextContent('5'),
    );
    expect(await screen.findByText('1 задача · 5 SP')).toBeInTheDocument();
    expect(patched).toEqual(['TKT-1']);
  });
});
