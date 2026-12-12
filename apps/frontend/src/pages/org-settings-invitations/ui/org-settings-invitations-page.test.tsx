import { screen, within } from '@testing-library/react';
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

function openInvitations(width = 1280) {
  restoreViewport = setViewportWidth(width);
  return renderWithProviders('/o/acme/settings/invitations');
}

const rowOf = (email: string) => screen.getByRole('row', { name: new RegExp(email) });

describe('OrgSettingsInvitationsPage', () => {
  it('sends the invitations from the form, clears it and lists them as pending', async () => {
    const { sent } = invitationsServer({ role: 'admin' });
    openInvitations();
    await userEvent.type(
      await screen.findByLabelText('Адреса коллег'),
      'vera@example.com, gleb@example.com',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(await screen.findByText('Приглашения отправлены: 2')).toBeInTheDocument();
    expect(sent).toEqual([{ emails: ['vera@example.com', 'gleb@example.com'], role: 'member' }]);
    expect(screen.getByLabelText('Адреса коллег')).toHaveValue('');
    expect(
      within(await screen.findByRole('row', { name: /vera@example.com/ })).getByText('Ожидает'),
    ).toBeInTheDocument();
    expect(within(rowOf('gleb@example.com')).getByText('Ожидает')).toBeInTheDocument();
  });

  it('shows the conflict with the address and keeps the typed addresses', async () => {
    invitationsServer({ role: 'admin' });
    server.use(
      http.post('*/api/organizations/:orgId/invitations', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            message: 'already member',
            code: 'ALREADY_MEMBER',
            details: { emails: ['vera@example.com'] },
          },
          { status: 409 },
        ),
      ),
    );
    openInvitations();
    const field = await screen.findByLabelText('Адреса коллег');
    await userEvent.type(field, 'vera@example.com, gleb@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(
      await screen.findByText('Уже состоят в организации: vera@example.com'),
    ).toBeInTheDocument();
    expect(field).toHaveValue('vera@example.com, gleb@example.com');
  });

  it('copies the link of a pending invitation and tells about it', async () => {
    const pending = makeSentInvitation({ email: 'ivan@example.com' });
    invitationsServer({ role: 'admin', invitations: [pending] });
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    try {
      openInvitations();
      await screen.findByRole('table');
      await userEvent.click(
        screen.getByRole('button', { name: 'Скопировать ссылку: ivan@example.com' }),
      );

      expect(await screen.findByText('Ссылка скопирована')).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith(`https://takt.app/invite/${pending.id}-token`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('offers copy, resend and revoke for a pending invitation and only resend for an expired one', async () => {
    invitationsServer({
      invitations: [
        makeSentInvitation({ email: 'ivan@example.com' }),
        makeSentInvitation({ email: 'olga@example.com', status: 'expired' }),
        makeSentInvitation({ email: 'petr@example.com', status: 'revoked' }),
      ],
    });
    openInvitations();
    await screen.findByRole('table');

    expect(within(rowOf('ivan@example.com')).getAllByRole('button')).toHaveLength(3);
    const expired = within(rowOf('olga@example.com'));
    expect(expired.getByText('Истекло')).toBeInTheDocument();
    expect(expired.getAllByRole('button')).toHaveLength(1);
    expect(
      expired.getByRole('button', { name: 'Отправить повторно: olga@example.com' }),
    ).toBeInTheDocument();
    expect(within(rowOf('petr@example.com')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('resends an expired invitation and the row becomes pending', async () => {
    const expired = makeSentInvitation({ email: 'olga@example.com', status: 'expired' });
    const { resent } = invitationsServer({ invitations: [expired] });
    openInvitations();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Отправить повторно: olga@example.com' }),
    );

    expect(await screen.findByText('Приглашение отправлено повторно')).toBeInTheDocument();
    expect(resent).toEqual([expired.id]);
    expect(await within(rowOf('olga@example.com')).findByText('Ожидает')).toBeInTheDocument();
  });

  it('revokes a pending invitation and the row shows the revoked status', async () => {
    const pending = makeSentInvitation({ email: 'ivan@example.com' });
    const { revoked } = invitationsServer({ invitations: [pending] });
    openInvitations();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Отозвать: ivan@example.com' }),
    );

    expect(await within(rowOf('ivan@example.com')).findByText('Отозвано')).toBeInTheDocument();
    expect(revoked).toEqual([pending.id]);
  });

  it('replaces the form with a hint and a resend button while the email is not verified', async () => {
    invitationsServer({ role: 'owner', emailVerified: false });
    let requested = false;
    server.use(
      http.post('*/api/auth/send-verification-email', () => {
        requested = true;
        return HttpResponse.json({ status: true });
      }),
    );
    openInvitations();

    expect(
      await screen.findByText('Подтвердите email, чтобы приглашать коллег'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Адреса коллег')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Отправить письмо повторно' }));
    expect(await screen.findByText('Письмо отправлено на anna@example.com')).toBeInTheDocument();
    expect(requested).toBe(true);
  });

  it('shows «Приглашений пока нет» instead of the table for an empty list', async () => {
    invitationsServer({ invitations: [] });
    openInvitations();

    expect(await screen.findByText('Приглашений пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows «Недостаточно прав» to a member', async () => {
    invitationsServer({ role: 'member' });
    openInvitations();

    expect(await screen.findByText('Недостаточно прав')).toBeInTheDocument();
    expect(screen.queryByLabelText('Адреса коллег')).not.toBeInTheDocument();
  });

  it('shows the invitations as cards below 768px', async () => {
    invitationsServer({ invitations: [makeSentInvitation({ email: 'ivan@example.com' })] });
    openInvitations(390);

    const list = await screen.findByRole('list', { name: 'Отправленные приглашения' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getByText('ivan@example.com')).toBeInTheDocument();
    expect(
      within(list).getByRole('button', { name: 'Отозвать: ivan@example.com' }),
    ).toBeInTheDocument();
  });
});
