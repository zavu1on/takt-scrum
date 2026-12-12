import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { makeMember, membersServer } from '@/test/members';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

const anna = makeMember({ name: 'Анна', role: 'owner' });
const vera = makeMember({ name: 'Вера', role: 'member' });

async function pickAdminForVera(code: string, text: string) {
  membersServer(anna, [vera]);
  server.use(
    http.patch('*/api/organizations/:orgId/members/:membershipId', () =>
      HttpResponse.json(
        { statusCode: 409, error: 'Conflict', message: text, code },
        { status: code === 'FORBIDDEN_ROLE' ? 403 : 409 },
      ),
    ),
  );
  restoreViewport = setViewportWidth(1280);
  renderWithProviders('/o/acme/settings/members');
  await userEvent.click(await screen.findByRole('combobox', { name: 'Роль: Вера' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Администратор' }));
}

describe('MemberRoleSelect', () => {
  it('keeps the old role and tells about the failure when the server refuses', async () => {
    await pickAdminForVera('FORBIDDEN_ROLE', 'forbidden');

    expect(await screen.findByText('Недостаточно прав, чтобы менять роль')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Роль: Вера' })).toHaveTextContent('Участник');
  });

  it('tells that the role of the owner is locked', async () => {
    await pickAdminForVera('OWNER_ROLE_LOCKED', 'locked');

    expect(await screen.findByText(/Роль владельца нельзя изменить здесь/)).toBeInTheDocument();
  });
});
