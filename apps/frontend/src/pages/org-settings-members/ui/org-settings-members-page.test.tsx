import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { makeMember, membersServer } from '@/test/members';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

const anna = makeMember({ name: 'Анна', email: 'anna@example.com', role: 'owner' });
const boris = makeMember({ name: 'Борис', email: 'boris@example.com', role: 'admin' });
const vera = makeMember({ name: 'Вера', email: 'vera@example.com', role: 'member' });

async function openMembers(viewer = anna, others = [boris, vera]) {
  const handlers = membersServer(viewer, others);
  restoreViewport = setViewportWidth(1280);
  const view = renderWithProviders('/o/acme/settings/members');
  await screen.findByRole('table');
  return { ...handlers, ...view };
}

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

describe('OrgSettingsMembersPage', () => {
  it('lists the members with email, role and joining date and marks the current user', async () => {
    await openMembers();

    expect(screen.getAllByRole('row')).toHaveLength(4);
    const own = rowOf('Анна');
    expect(within(own).getByText('Вы')).toBeInTheDocument();
    expect(within(own).getByText('anna@example.com')).toBeInTheDocument();
    expect(within(own).getByText('Владелец')).toBeInTheDocument();
    expect(within(own).getByText(/15 янв/)).toBeInTheDocument();
    expect(within(rowOf('Борис')).queryByText('Вы')).not.toBeInTheDocument();
  });

  it('finds a member by a part of the name', async () => {
    await openMembers();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск по имени и email' }), 'бор');

    expect(screen.getByRole('row', { name: /Борис/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Анна/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Вера/ })).not.toBeInTheDocument();
  });

  it('shows only the members with the chosen role', async () => {
    await openMembers();
    await userEvent.click(screen.getByRole('combobox', { name: 'Фильтр по роли' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Администратор' }));

    expect(screen.getByRole('row', { name: /Борис/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Вера/ })).not.toBeInTheDocument();
  });

  it('shows «Никого не нашли» with a button that resets the filters', async () => {
    await openMembers();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск по имени и email' }), 'zzz');

    expect(screen.getByText('Никого не нашли')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(await screen.findByRole('row', { name: /Вера/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск по имени и email' })).toHaveValue('');
  });

  it('shows the new role in the row after the owner picks it', async () => {
    const { roleChanges } = await openMembers();
    await userEvent.click(screen.getByRole('combobox', { name: 'Роль: Вера' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Администратор' }));

    expect(await screen.findByRole('combobox', { name: 'Роль: Вера' })).toHaveTextContent(
      'Администратор',
    );
    expect(roleChanges).toEqual([{ membershipId: vera.membershipId, role: 'admin' }]);
  });

  it('removes a member after the confirmation', async () => {
    const { removed } = await openMembers();
    await userEvent.click(screen.getByRole('button', { name: 'Удалить из организации: Вера' }));
    expect(await screen.findByText('Удалить Вера из организации?')).toBeInTheDocument();
    expect(removed).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('row', { name: /Вера/ })).not.toBeInTheDocument(),
    );
    expect(removed).toEqual([vera.membershipId]);
  });

  it('keeps the member when the confirmation is cancelled', async () => {
    const { removed } = await openMembers();
    await userEvent.click(screen.getByRole('button', { name: 'Удалить из организации: Вера' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Отмена' }));

    expect(screen.getByRole('row', { name: /Вера/ })).toBeInTheDocument();
    expect(removed).toEqual([]);
  });

  it('shows a member the table without role selects and remove actions', async () => {
    await openMembers(vera, [anna, boris]);

    expect(screen.getByRole('row', { name: /Анна/ })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Роль:/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Удалить из организации/ }),
    ).not.toBeInTheDocument();
  });

  it('gives an admin no controls in the row of the owner', async () => {
    await openMembers(boris, [anna, vera]);

    const owner = rowOf('Анна');
    expect(within(owner).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(owner).queryByRole('button')).not.toBeInTheDocument();
    expect(within(owner).getByText('Владелец')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Роль: Вера' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Роль: Борис' })).not.toBeInTheDocument();
  });

  it('shows the members as cards below 768px', async () => {
    membersServer(anna, [boris, vera]);
    restoreViewport = setViewportWidth(390);
    renderWithProviders('/o/acme/settings/members');

    expect(await screen.findByRole('list', { name: 'Участники организации' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = screen.getAllByRole('listitem');
    expect(cards).toHaveLength(3);
    expect(within(cards[2]!).getByText('vera@example.com')).toBeInTheDocument();
    expect(within(cards[2]!).getByRole('combobox', { name: 'Роль: Вера' })).toBeInTheDocument();
  });

  it('shows a lone owner her row and «Пригласите команду» without search and role filter', async () => {
    await openMembers(anna, []);

    expect(within(rowOf('Анна')).getByText('Вы')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Пригласите команду' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Фильтр по роли' })).not.toBeInTheDocument();
  });

  it('opens the invitations from «Пригласите команду»', async () => {
    const { router } = await openMembers(anna, []);
    server.use(http.get('*/api/organizations/:orgId/invitations', () => HttpResponse.json([])));

    await userEvent.click(screen.getByRole('link', { name: 'Пригласить коллег' }));

    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme/settings/invitations'),
    );
  });

  it('shows the search, the filter and no «Пригласите команду» to two members', async () => {
    await openMembers(anna, [boris]);

    expect(screen.getByRole('searchbox', { name: 'Поиск по имени и email' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Фильтр по роли' })).toBeInTheDocument();
    expect(rowOf('Анна')).toBeInTheDocument();
    expect(rowOf('Борис')).toBeInTheDocument();
    expect(screen.queryByText('Пригласите команду')).not.toBeInTheDocument();
  });

  it('shows her row and the block after the owner removes the colleague found by search', async () => {
    await openMembers(anna, [boris]);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск по имени и email' }), 'бор');

    await userEvent.click(screen.getByRole('button', { name: 'Удалить из организации: Борис' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Удалить' }));

    expect(await screen.findByText('Пригласите команду')).toBeInTheDocument();
    expect(rowOf('Анна')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Борис/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Никого не нашли')).not.toBeInTheDocument();
  });
});
