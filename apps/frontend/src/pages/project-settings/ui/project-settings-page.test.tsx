import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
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
  makeProjectMember,
  projectDetailIs,
  projectMembersAre,
  projectMembersFail,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';
import type { ProjectAccess } from '@takt/contracts';
import { http, type RequestHandler } from 'msw';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const anna = makeUser({ name: 'Анна', email: 'anna@acme.io' });
const annaInProject = makeProjectMember({
  userId: anna.id,
  name: 'Анна',
  email: 'anna@acme.io',
  role: 'lead',
});
const vera = makeProjectMember({
  name: 'Вера',
  email: 'vera@acme.io',
  role: 'member',
  scrumRole: 'developer',
});

function open({
  access = LEAD_ACCESS,
  width = 1280,
  members = projectMembersAre([annaInProject, vera]),
}: { access?: ProjectAccess; width?: number; members?: RequestHandler } = {}) {
  restoreViewport = setViewportWidth(width);
  server.use(
    meAs(anna),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    members,
  );
  return renderWithProviders('/o/acme/p/TKT/settings');
}

describe('ProjectSettingsPage', () => {
  it('shows the members with roles, scrum roles and the mark «Вы»', async () => {
    open({ access: { role: 'viewer', scrumRole: null, permissions: ['view'] } });
    expect(await screen.findByRole('heading', { name: 'Настройки проекта' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Участники проекта' })).toBeInTheDocument();
    const own = await screen.findByRole('row', { name: /Анна/ });
    expect(within(own).getByText('Вы')).toBeInTheDocument();
    expect(within(own).getByText('anna@acme.io')).toBeInTheDocument();
    expect(within(own).getByText('Lead')).toBeInTheDocument();
    expect(within(own).getByText('—')).toBeInTheDocument();
    const other = screen.getByRole('row', { name: /Вера/ });
    expect(within(other).queryByText('Вы')).not.toBeInTheDocument();
    expect(within(other).getByText('Member')).toBeInTheDocument();
    expect(within(other).getByText('Developer')).toBeInTheDocument();
    expect(
      screen.getByText('Owner и Admin организации управляют всеми проектами.'),
    ).toBeInTheDocument();
  });

  it('shows no actions to a viewer without manage_members', async () => {
    open({ access: { role: 'viewer', scrumRole: null, permissions: ['view'] } });
    await screen.findByRole('row', { name: /Вера/ });
    expect(screen.queryByRole('button', { name: 'Добавить участника' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Убрать из проекта/ })).not.toBeInTheDocument();
  });

  it('shows a skeleton while the members load', async () => {
    const { container } = open({
      members: http.get(
        '*/api/organizations/:orgId/projects/:key/members',
        () => new Promise(() => {}),
      ),
    });
    await screen.findByRole('heading', { name: 'Участники проекта' });
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows an error with «Повторить» and recovers', async () => {
    open({ members: projectMembersFail() });
    await screen.findByText('Не удалось загрузить участников проекта');
    server.use(projectMembersAre([annaInProject, vera]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('row', { name: /Вера/ })).toBeInTheDocument();
  });

  it('shows every member as a card without a table at 390px', async () => {
    open({ width: 390 });
    const list = await screen.findByRole('list', { name: 'Участники проекта' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(within(cards[1]!).getByText('vera@acme.io')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Developer')).toBeInTheDocument();
  });
});
