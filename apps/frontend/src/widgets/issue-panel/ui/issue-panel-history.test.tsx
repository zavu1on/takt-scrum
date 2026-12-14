import type { ProjectAccess } from '@takt/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { commentsAre } from '@/test/comments';
import { historyFails, historyIs, makeHistoryEntry } from '@/test/history';
import {
  backlogIs,
  issueDetailIs,
  issueUpdateFails,
  issueUpdates,
  labelsAre,
  makeIssue,
  makeIssueDetail,
} from '@/test/issues';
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
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

const VIEWER_ACCESS: ProjectAccess = {
  role: 'viewer',
  scrumRole: null,
  permissions: ['view', 'comment'],
};

async function openCard(access: ProjectAccess = LEAD_ACCESS) {
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', priority: 'medium' });
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectMembersAre([]),
    labelsAre([]),
    projectVisitsAccepted(),
    backlogIs([makeIssue({ ...card })]),
    issueDetailIs(card),
    commentsAre([]),
  );
  renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return { panel, card };
}

async function openHistory(panel: HTMLElement) {
  await userEvent.setup().click(within(panel).getByRole('tab', { name: 'История' }));
}

describe('IssuePanel history tab', () => {
  it('puts the tab «История» right of «Комментарии» and shows the entries from the oldest, to a Viewer too', async () => {
    server.use(
      historyIs([
        makeHistoryEntry({ kind: 'created' }),
        makeHistoryEntry({
          kind: 'updated',
          change: { field: 'priority', from: 'medium', to: 'high' },
        }),
      ]),
    );
    const { panel } = await openCard(VIEWER_ACCESS);
    await within(panel).findByRole('tab', { name: 'Комментарии 0' });
    const tabs = within(panel).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Комментарии 0', 'История']);

    await openHistory(panel);

    const items = await within(panel).findAllByRole('article');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Задача создана')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Приоритет: Средний → Высокий')).toBeInTheDocument();
  });

  it('shows a busy skeleton while the history loads', async () => {
    server.use(http.get('*/history', () => new Promise(() => {})));
    const { panel } = await openCard();
    await openHistory(panel);
    await waitFor(() => expect(panel.querySelector('[aria-busy="true"]')).toBeInTheDocument());
  });

  it('shows «Истории пока нет» for an issue without entries', async () => {
    server.use(historyIs([]));
    const { panel } = await openCard();
    await openHistory(panel);
    expect(await within(panel).findByText('Истории пока нет')).toBeInTheDocument();
  });

  it('shows the error with «Повторить» that loads the history again', async () => {
    server.use(historyFails(500));
    const { panel } = await openCard();
    await openHistory(panel);
    expect(await within(panel).findByText('Не удалось загрузить историю')).toBeInTheDocument();

    server.use(historyIs([makeHistoryEntry({ kind: 'created' })]));
    await userEvent.setup().click(within(panel).getByRole('button', { name: 'Повторить' }));

    expect(await within(panel).findByText('Задача создана')).toBeInTheDocument();
  });

  describe('after a save with the tab open', () => {
    const priorityChange = makeHistoryEntry({
      kind: 'updated',
      change: { field: 'priority', from: 'medium', to: 'high' },
    });

    async function setPriorityHigh(panel: HTMLElement) {
      const user = userEvent.setup();
      const value = within(panel).getByText('Приоритет', { selector: 'dt' })
        .nextElementSibling as HTMLElement;
      await user.click(within(value).getByRole('combobox'));
      await user.click(await screen.findByRole('option', { name: 'Высокий' }));
    }

    it('shows the new entry that the second answer of the server holds', async () => {
      let calls = 0;
      server.use(
        http.get('*/history', () => {
          calls += 1;
          return HttpResponse.json(
            calls === 1
              ? [makeHistoryEntry({ kind: 'created' })]
              : [makeHistoryEntry({ kind: 'created' }), priorityChange],
          );
        }),
      );
      const { panel, card } = await openCard();
      server.use(issueUpdates(card));
      await openHistory(panel);
      await within(panel).findByText('Задача создана');
      expect(within(panel).queryByText('Приоритет: Средний → Высокий')).not.toBeInTheDocument();

      await setPriorityHigh(panel);

      expect(await within(panel).findByText('Приоритет: Средний → Высокий')).toBeInTheDocument();
    });

    it('adds no entry when the save fails', async () => {
      let calls = 0;
      server.use(
        http.get('*/history', () => {
          calls += 1;
          return HttpResponse.json([makeHistoryEntry({ kind: 'created' })]);
        }),
        issueUpdateFails(500),
      );
      const { panel } = await openCard();
      await openHistory(panel);
      await within(panel).findByText('Задача создана');

      await setPriorityHigh(panel);

      expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument();
      expect(within(panel).queryByText('Приоритет: Средний → Высокий')).not.toBeInTheDocument();
      expect(calls).toBe(1);
    });
  });
});
