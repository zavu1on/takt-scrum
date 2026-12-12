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
afterEach(() => {
  restoreViewport?.();
  vi.unstubAllGlobals();
});

describe('CopyInvitationLinkButton', () => {
  it('tells about the failure when the clipboard refuses the link', async () => {
    invitationsServer({ invitations: [makeSentInvitation({ email: 'ivan@example.com' })] });
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: {
        writeText: vi.fn<(text: string) => Promise<void>>().mockRejectedValue(new Error('denied')),
      },
    });
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/invitations');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Скопировать ссылку: ivan@example.com' }),
    );

    expect(await screen.findByText('Не удалось скопировать ссылку')).toBeInTheDocument();
    expect(screen.queryByText('Ссылка скопирована')).not.toBeInTheDocument();
  });

  it('tells about the failure when the server cannot give the link', async () => {
    invitationsServer({ invitations: [makeSentInvitation({ email: 'ivan@example.com' })] });
    server.use(
      http.get('*/api/organizations/:orgId/invitations/:id/link', () =>
        HttpResponse.json(
          { statusCode: 404, error: 'Not Found', message: 'gone' },
          { status: 404 },
        ),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/invitations');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Скопировать ссылку: ivan@example.com' }),
    );

    expect(await screen.findByText('Не удалось скопировать ссылку')).toBeInTheDocument();
  });
});
