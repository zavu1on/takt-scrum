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

describe('ResendInvitationButton', () => {
  it('tells about the failure when the server refuses', async () => {
    invitationsServer({
      invitations: [makeSentInvitation({ email: 'olga@example.com', status: 'expired' })],
    });
    server.use(
      http.post('*/api/organizations/:orgId/invitations/:id/resend', () =>
        HttpResponse.json({ statusCode: 500, error: 'Internal', message: 'boom' }, { status: 500 }),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/invitations');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Отправить повторно: olga@example.com' }),
    );

    expect(
      await screen.findByText('Не удалось отправить приглашение повторно'),
    ).toBeInTheDocument();
  });
});
