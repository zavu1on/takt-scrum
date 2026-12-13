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

describe('RemoveMemberButton', () => {
  it('closes the dialog, keeps the member and tells about the failure', async () => {
    const anna = makeMember({ name: 'Анна', role: 'owner' });
    membersServer(anna, [makeMember({ name: 'Вера' })]);
    server.use(
      http.delete('*/api/organizations/:orgId/members/:membershipId', () =>
        HttpResponse.json(
          { statusCode: 500, error: 'Internal Server Error', message: 'boom' },
          { status: 500 },
        ),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/members');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Удалить из организации: Вера' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Удалить' }));

    expect(await screen.findByText('Не удалось удалить участника')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Вера/ })).toBeInTheDocument();
  });
});
