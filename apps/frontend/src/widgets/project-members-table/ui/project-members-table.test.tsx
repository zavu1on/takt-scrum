import type {
  AddProjectMemberRequest,
  ProjectMemberResponse,
  UpdateProjectMemberRequest,
} from '@takt/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { makeMember } from '@/test/members';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  makeProject,
  makeProjectMember,
  projectDetailIs,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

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
const veraInOrganization = makeMember({ name: 'Вера', email: 'vera@acme.io' });
const annaInOrganization = makeMember({
  userId: anna.id,
  name: 'Анна',
  email: 'anna@acme.io',
  role: 'owner',
});

/** Opens the settings page with a stateful list of project members behind the API. */
function open(initial: ProjectMemberResponse[] = [annaInProject]) {
  restoreViewport = setViewportWidth(1280);
  let members = [...initial];
  const added: AddProjectMemberRequest[] = [];
  const updated: UpdateProjectMemberRequest[] = [];
  const removed: string[] = [];
  server.use(
    meAs(anna),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/members', () => HttpResponse.json(members)),
    http.get('*/api/organizations/:orgId/members', () =>
      HttpResponse.json([annaInOrganization, veraInOrganization]),
    ),
    http.patch(
      '*/api/organizations/:orgId/projects/:key/members/:membershipId',
      async ({ params, request }) => {
        const body = (await request.json()) as UpdateProjectMemberRequest;
        updated.push(body);
        const found = members.find((member) => member.membershipId === params.membershipId)!;
        const next = { ...found, ...body };
        members = members.map((member) => (member === found ? next : member));
        return HttpResponse.json(next);
      },
    ),
    http.delete('*/api/organizations/:orgId/projects/:key/members/:membershipId', ({ params }) => {
      removed.push(String(params.membershipId));
      members = members.filter((member) => member.membershipId !== params.membershipId);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post('*/api/organizations/:orgId/projects/:key/members', async ({ request }) => {
      const body = (await request.json()) as AddProjectMemberRequest;
      added.push(body);
      const created = makeProjectMember({
        name: 'Вера',
        email: 'vera@acme.io',
        role: body.role,
        scrumRole: body.scrumRole ?? null,
      });
      members = [...members, created];
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  renderWithProviders('/o/acme/p/TKT/settings');
  return { added, updated, removed };
}

describe('ProjectMembersTable: adding a member', () => {
  it('adds Vera with the role «Viewer» and the scrum role «Product Owner»', async () => {
    const { added } = open();
    await screen.findByRole('row', { name: /Анна/ });
    await userEvent.click(screen.getByRole('button', { name: 'Добавить участника' }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить участника' });
    expect(within(dialog).getByRole('combobox', { name: 'Роль' })).toHaveTextContent('Member');
    expect(within(dialog).getByRole('combobox', { name: 'Скрам-роль' })).toHaveTextContent(
      'Без скрам-роли',
    );

    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Участник' }));
    await userEvent.type(screen.getByPlaceholderText('Поиск по имени или email'), 'vera@');
    expect(screen.queryByRole('option', { name: /Анна/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: /Вера/ }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Роль' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Viewer' }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Скрам-роль' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Product Owner' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    const row = await screen.findByRole('row', { name: /Вера/ });
    expect(within(row).getByText('Viewer')).toBeInTheDocument();
    expect(within(row).getByText('Product Owner')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(added).toEqual([
      { membershipId: veraInOrganization.membershipId, role: 'viewer', scrumRole: 'product_owner' },
    ]);
  });

  it('says everybody is already in the project and disables «Добавить»', async () => {
    const vera = makeProjectMember({ name: 'Вера', email: 'vera@acme.io' });
    open([annaInProject, { ...vera, userId: veraInOrganization.userId }]);
    await screen.findByRole('row', { name: /Вера/ });
    await userEvent.click(screen.getByRole('button', { name: 'Добавить участника' }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить участника' });
    expect(
      await within(dialog).findByText('Все участники организации уже в проекте'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить' })).toBeDisabled();
  });

  it('shows an error under the field and sends nothing when no member is picked', async () => {
    const { added } = open();
    await screen.findByRole('row', { name: /Анна/ });
    await userEvent.click(screen.getByRole('button', { name: 'Добавить участника' }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить участника' });
    await within(dialog).findByRole('combobox', { name: 'Участник' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(await within(dialog).findByText('Выберите участника')).toBeInTheDocument();
    expect(added).toHaveLength(0);
  });

  it.each([
    [404, 'Участник не найден в организации'],
    [409, 'Участник уже состоит в проекте'],
  ])('shows the error %i under the field', async (status, text) => {
    open();
    server.use(
      http.post('*/api/organizations/:orgId/projects/:key/members', () =>
        HttpResponse.json({ statusCode: status, error: 'Error', message: 'x' }, { status }),
      ),
    );
    await screen.findByRole('row', { name: /Анна/ });
    await userEvent.click(screen.getByRole('button', { name: 'Добавить участника' }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить участника' });
    await userEvent.click(await within(dialog).findByRole('combobox', { name: 'Участник' }));
    await userEvent.click(await screen.findByRole('option', { name: /Вера/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(await within(dialog).findByText(text)).toBeInTheDocument();
  });
});

describe('ProjectMembersTable: changing roles', () => {
  const vera = makeProjectMember({ name: 'Вера', email: 'vera@acme.io', role: 'member' });

  it('shows the new scrum role in the row of Vera without a reload', async () => {
    const { updated } = open([annaInProject, vera]);
    await screen.findByRole('row', { name: /Вера/ });
    await userEvent.click(screen.getByRole('combobox', { name: 'Скрам-роль: Вера' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Scrum Master' }));

    expect(screen.getByRole('combobox', { name: 'Скрам-роль: Вера' })).toHaveTextContent(
      'Scrum Master',
    );
    await waitFor(() => expect(updated).toEqual([{ scrumRole: 'scrum_master' }]));
  });

  it('brings back «Lead» and tells about the last Lead', async () => {
    open([annaInProject, vera]);
    server.use(
      http.patch('*/api/organizations/:orgId/projects/:key/members/:membershipId', () =>
        HttpResponse.json(
          { statusCode: 409, error: 'Conflict', message: 'x', code: 'LAST_PROJECT_LEAD' },
          { status: 409 },
        ),
      ),
    );
    await screen.findByRole('row', { name: /Анна/ });
    await userEvent.click(screen.getByRole('combobox', { name: 'Роль: Анна' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Member' }));

    expect(
      await screen.findByText('В проекте должен остаться хотя бы один Lead'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Роль: Анна' })).toHaveTextContent('Lead'),
    );
  });
});

describe('ProjectMembersTable: removing a member', () => {
  const vera = makeProjectMember({ name: 'Вера', email: 'vera@acme.io', role: 'member' });

  it('removes Vera after the confirmation', async () => {
    const { removed } = open([annaInProject, vera]);
    await screen.findByRole('row', { name: /Вера/ });
    await userEvent.click(screen.getByRole('button', { name: 'Убрать из проекта: Вера' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Убрать' }));

    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /Вера/ })).not.toBeInTheDocument(),
    );
    expect(removed).toEqual([vera.membershipId]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('keeps Vera and sends nothing after «Отмена»', async () => {
    const { removed } = open([annaInProject, vera]);
    await screen.findByRole('row', { name: /Вера/ });
    await userEvent.click(screen.getByRole('button', { name: 'Убрать из проекта: Вера' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('row', { name: /Вера/ })).toBeInTheDocument();
    expect(removed).toHaveLength(0);
  });

  it('tells about the last Lead and keeps the member', async () => {
    open([annaInProject, vera]);
    server.use(
      http.delete('*/api/organizations/:orgId/projects/:key/members/:membershipId', () =>
        HttpResponse.json(
          { statusCode: 409, error: 'Conflict', message: 'x', code: 'LAST_PROJECT_LEAD' },
          { status: 409 },
        ),
      ),
    );
    await screen.findByRole('row', { name: /Анна/ });
    await userEvent.click(screen.getByRole('button', { name: 'Убрать из проекта: Анна' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Убрать' }));

    expect(
      await screen.findByText('В проекте должен остаться хотя бы один Lead'),
    ).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Анна/ })).toBeInTheDocument();
  });
});
