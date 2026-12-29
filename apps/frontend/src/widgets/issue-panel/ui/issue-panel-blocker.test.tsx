import type { ProjectAccess } from '@takt/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { IssueCard } from '@/entities/issue';
import { commentsAre } from '@/test/comments';
import { makeHistoryEntry } from '@/test/history';
import {
  backlogIs,
  blockingFails,
  issueDetailIs,
  issueIsBlocked,
  labelsAre,
  makeIssue,
  makeIssueDetail,
  unblockingFails,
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

const KEYS_ISSUE = makeIssue({ key: 'TKT-5', title: 'Выдать ключи API' });

/** Opens the card `TKT-1`. Any card key in the address is answered by the matching card. */
async function openCard(overrides: Partial<IssueCard> = {}, access: ProjectAccess = LEAD_ACCESS) {
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', ...overrides });
  const other = makeIssue({ key: 'TKT-2', title: 'Вторая' });
  const keysCard = makeIssueDetail({ ...KEYS_ISSUE });
  server.use(
    http.get('*/api/organizations/:orgId/projects/:key/issues/TKT-5', () =>
      HttpResponse.json(keysCard),
    ),
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectMembersAre([]),
    labelsAre([]),
    projectVisitsAccepted(),
    backlogIs([makeIssue({ ...card }), other, KEYS_ISSUE]),
    issueDetailIs(card),
    commentsAre([]),
  );
  const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return { panel, router, card };
}

const BLOCKED: IssueCard['blocker'] = {
  reason: 'Нужны ключи',
  blockingIssue: { id: KEYS_ISSUE.id, key: 'TKT-5', title: 'Выдать ключи API' },
};

describe('IssuePanel blocker banner', () => {
  it('shows the reason and the link to the blocking issue to an implicit Viewer, without buttons', async () => {
    const { panel } = await openCard({ blocker: BLOCKED }, VIEWER_ACCESS);

    const banner = within(panel).getByRole('region', { name: 'Заблокировано' });
    expect(banner).toHaveTextContent('Нужны ключи');
    expect(
      within(banner).getByRole('link', { name: 'Блокирующая задача: TKT-5 Выдать ключи API' }),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: 'Снять блокировку' }),
    ).not.toBeInTheDocument();
  });

  it('shows no banner for an issue that is not blocked', async () => {
    const { panel } = await openCard();
    expect(within(panel).queryByRole('region', { name: 'Заблокировано' })).not.toBeInTheDocument();
  });

  it('opens the card of the blocking issue by the link', async () => {
    const { panel, router } = await openCard({ blocker: BLOCKED });

    await userEvent
      .setup()
      .click(within(panel).getByRole('link', { name: /Блокирующая задача: TKT-5/ }));

    expect(
      await within(await screen.findByRole('dialog')).findByRole('heading', {
        level: 2,
        name: 'Выдать ключи API',
      }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-5');
  });
});

describe('IssuePanel blocking', () => {
  it('blocks the issue with a reason and a chosen blocking issue and shows the mark in the backlog', async () => {
    const { panel, card } = await openCard();
    let blocked = false;
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
        HttpResponse.json({
          sections: [
            {
              kind: 'backlog',
              issues: [
                makeIssue({
                  ...card,
                  blocker: blocked ? { reason: 'Нужны ключи', blockingIssue: null } : null,
                }),
                KEYS_ISSUE,
              ],
            },
          ],
          velocity: null,
          velocitySprints: 0,
        }),
      ),
      issueIsBlocked(card, [KEYS_ISSUE], () => {
        blocked = true;
      }),
    );
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), 'Нужны ключи');
    await user.click(screen.getByRole('combobox', { name: /Блокирующая задача/ }));
    await user.click(await screen.findByRole('option', { name: /TKT-5/ }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    const banner = await within(panel).findByRole('region', { name: 'Заблокировано' });
    expect(banner).toHaveTextContent('Нужны ключи');
    expect(
      within(banner).getByRole('link', { name: 'Блокирующая задача: TKT-5 Выдать ключи API' }),
    ).toBeInTheDocument();
    expect(
      await within(screen.getByRole('list', { name: 'Бэклог' })).findByLabelText(
        'Заблокировано: Нужны ключи',
      ),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Заблокировать' })).not.toBeInTheDocument();
  });

  it('keeps «Сохранить» disabled for a reason of spaces and sends nothing', async () => {
    const { panel, card } = await openCard();
    const requests: unknown[] = [];
    server.use(issueIsBlocked(card, [], (request) => requests.push(request)));
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), '   ');

    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(requests).toEqual([]);
  });

  it('offers the issues of the backlog but not the current one', async () => {
    const { panel } = await openCard();
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.click(await screen.findByRole('combobox', { name: /Блокирующая задача/ }));

    const options = await screen.findAllByRole('option');
    const names = options.map((option) => option.textContent);
    expect(names).toContain('TKT-5 Выдать ключи API');
    expect(names).toContain('TKT-2 Вторая');
    expect(names.some((name) => name?.startsWith('TKT-1 '))).toBe(false);
  });

  it('keeps the form open with a message when the blocking issue is gone, and shows no banner', async () => {
    const { panel } = await openCard();
    server.use(blockingFails(400, 'BLOCKING_ISSUE_NOT_FOUND'));
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), 'Нужны ключи');
    await user.click(screen.getByRole('combobox', { name: /Блокирующая задача/ }));
    await user.click(await screen.findByRole('option', { name: /TKT-5/ }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Блокирующая задача не найдена. Выберите другую',
    );
    expect(screen.getByRole('textbox', { name: 'Причина' })).toHaveValue('Нужны ключи');
    expect(within(panel).queryByRole('region', { name: 'Заблокировано' })).not.toBeInTheDocument();
  });

  it('has no «Заблокировать» for a Viewer', async () => {
    const { panel } = await openCard({}, VIEWER_ACCESS);
    expect(within(panel).queryByRole('button', { name: 'Заблокировать' })).not.toBeInTheDocument();
  });
});

describe('IssuePanel changing and removing a block', () => {
  it('opens the form with the current reason and saves a new one', async () => {
    const { panel, card } = await openCard({ blocker: BLOCKED });
    server.use(issueIsBlocked(card, [KEYS_ISSUE]));
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Изменить' }));
    const reason = await screen.findByRole('textbox', { name: 'Причина' });
    expect(reason).toHaveValue('Нужны ключи');
    await user.clear(reason);
    await user.type(reason, 'Ждём ревью');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    const banner = await within(panel).findByRole('region', { name: 'Заблокировано' });
    await waitFor(() => expect(banner).toHaveTextContent('Ждём ревью'));
    expect(banner).not.toHaveTextContent('Нужны ключи');
  });

  it('removes the banner and the mark of the row and offers «Заблокировать» again', async () => {
    const { panel, card } = await openCard({ blocker: BLOCKED });
    let blocked = true;
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
        HttpResponse.json({
          sections: [
            {
              kind: 'backlog',
              issues: [makeIssue({ ...card, blocker: blocked ? BLOCKED : null })],
            },
          ],
          velocity: null,
          velocitySprints: 0,
        }),
      ),
      http.delete('*/api/organizations/:orgId/projects/:key/issues/:issueRef/blocker', () => {
        blocked = false;
        return HttpResponse.json({ ...card, blocker: null });
      }),
    );
    const list = screen.getByRole('list', { name: 'Бэклог' });
    await within(list).findByLabelText('Заблокировано: Нужны ключи');

    await userEvent.setup().click(within(panel).getByRole('button', { name: 'Снять блокировку' }));

    expect(await within(panel).findByRole('button', { name: 'Заблокировать' })).toBeInTheDocument();
    expect(within(panel).queryByRole('region', { name: 'Заблокировано' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(list).queryByLabelText(/Заблокировано/)).not.toBeInTheDocument(),
    );
  });

  it('keeps the banner and shows a toast when removing the block fails', async () => {
    const { panel } = await openCard({ blocker: BLOCKED });
    server.use(unblockingFails(500));

    await userEvent.setup().click(within(panel).getByRole('button', { name: 'Снять блокировку' }));

    expect(await screen.findByText('Не удалось снять блокировку')).toBeInTheDocument();
    expect(within(panel).getByRole('region', { name: 'Заблокировано' })).toBeInTheDocument();
  });

  it('shows the new entry of a block on the open «История» tab, from the second answer of the server', async () => {
    const { panel, card } = await openCard();
    let calls = 0;
    server.use(
      http.get('*/history', () => {
        calls += 1;
        return HttpResponse.json(
          calls === 1
            ? [makeHistoryEntry({ kind: 'created' })]
            : [
                makeHistoryEntry({ kind: 'created' }),
                makeHistoryEntry({
                  kind: 'blocked',
                  blocker: { reason: 'Ждём дизайн', blockingIssue: null },
                }),
              ],
        );
      }),
      issueIsBlocked(card),
    );
    const user = userEvent.setup();
    await user.click(within(panel).getByRole('tab', { name: 'История' }));
    await within(panel).findByText('Задача создана');

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), 'Ждём дизайн');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await within(panel).findByText('Заблокировано: Ждём дизайн')).toBeInTheDocument();
  });
});
