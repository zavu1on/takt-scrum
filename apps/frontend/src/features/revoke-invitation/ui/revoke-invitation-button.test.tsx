import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { makeSentInvitation } from '@/test/invitations';
import { invitationsServer } from '@/test/organization-invitations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

describe('RevokeInvitationButton', () => {
  it('tells about the failure and keeps the invitation pending', async () => {
    invitationsServer({ invitations: [makeSentInvitation({ email: 'ivan@example.com' })] });
    server.use(
      http.post('*/api/organizations/:orgId/invitations/:id/revoke', () =>
        HttpResponse.json({ statusCode: 500, error: 'Internal', message: 'boom' }, { status: 500 }),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/invitations');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Отозвать: ivan@example.com' }),
    );

    expect(await screen.findByText('Не удалось отозвать приглашение')).toBeInTheDocument();
    expect(screen.getByText('Ожидает')).toBeInTheDocument();
  });
});
