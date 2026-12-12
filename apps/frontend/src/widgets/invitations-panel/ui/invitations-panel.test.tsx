import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { invitationsServer } from '@/test/organization-invitations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

describe('InvitationsPanel', () => {
  it('shows an error with a retry when the list fails', async () => {
    invitationsServer({});
    let fail = true;
    server.use(
      http.get('*/api/organizations/:orgId/invitations', () =>
        fail
          ? HttpResponse.json(
              { statusCode: 500, error: 'Internal', message: 'boom' },
              { status: 500 },
            )
          : HttpResponse.json([]),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/invitations');
    expect(await screen.findByText('Не удалось загрузить приглашения')).toBeInTheDocument();

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Приглашений пока нет')).toBeInTheDocument();
  });
});
