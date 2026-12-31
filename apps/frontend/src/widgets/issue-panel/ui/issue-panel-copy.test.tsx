import { commentsAre } from '@/test/comments';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { backlogIs, issueDetailIs, labelsAre, makeIssue, makeIssueDetail } from '@/test/issues';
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

function signedIn(access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    backlogIs([makeIssue({ key: 'TKT-1' })]),
    issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' })),
    commentsAre([]),
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({ sprint: null, issues: [] }),
    ),
    projectMembersAre([]),
    labelsAre([]),
  );
}

async function openCard(route = '/o/acme/p/TKT/issues/TKT-1', access: ProjectAccess = LEAD_ACCESS) {
  signedIn(access);
  renderWithProviders(route);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI' });
  return panel;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('IssuePanel copy', () => {
  it('copies the key on «C» and tells about it', async () => {
    const user = userEvent.setup();
    await openCard();

    await user.keyboard('c');

    expect(await screen.findByText('Ключ TKT-1 скопирован')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('TKT-1');
  });

  it('copies the direct link of a card that is open over the board', async () => {
    const user = userEvent.setup();
    const panel = await openCard('/o/acme/p/TKT/board/issues/TKT-1');

    await user.click(within(panel).getByRole('button', { name: 'Скопировать ссылку' }));

    expect(await screen.findByText('Ссылка скопирована')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/o/acme/p/TKT/issues/TKT-1`,
    );
  });

  it('lets an implicit Viewer copy the key with the button', async () => {
    const user = userEvent.setup();
    const panel = await openCard(undefined, {
      role: 'viewer',
      scrumRole: null,
      permissions: ['view'],
    });

    await user.click(within(panel).getByRole('button', { name: 'Скопировать ключ' }));

    expect(await screen.findByText('Ключ TKT-1 скопирован')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('TKT-1');
  });

  it('tells about the failure when the clipboard refuses on «C»', async () => {
    const user = userEvent.setup();
    await openCard();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));

    await user.keyboard('c');

    expect(await screen.findByText('Не удалось скопировать')).toBeInTheDocument();
    expect(screen.queryByText('Ключ TKT-1 скопирован')).not.toBeInTheDocument();
  });

  // A page on plain HTTP has no `navigator.clipboard` at all.
  it('tells about the failure when there is no clipboard', async () => {
    await openCard();
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });

    fireEvent.keyDown(document.body, { key: 'c', code: 'KeyC' });

    expect(await screen.findByText('Не удалось скопировать')).toBeInTheDocument();
  });

  it('has no buttons and no «C» when the issue is not found', async () => {
    const user = userEvent.setup();
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/issues/TKT-99', () =>
        HttpResponse.json(
          { statusCode: 404, error: 'Not Found', message: 'Issue not found' },
          { status: 404 },
        ),
      ),
    );
    renderWithProviders('/o/acme/p/TKT/issues/TKT-99');
    const panel = await screen.findByRole('dialog');
    await within(panel).findByText('Задача не найдена');
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');

    await user.keyboard('c');

    expect(within(panel).queryByRole('button', { name: /Скопировать/ })).not.toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });
});
