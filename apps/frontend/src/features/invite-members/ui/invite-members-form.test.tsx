import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { InviteMembersForm } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000099';

function setup() {
  const onInvited = vi.fn<() => void>();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <InviteMembersForm organizationId={ORG_ID} onInvited={onInvited}>
        <button type="button">Пропустить</button>
      </InviteMembersForm>
    </QueryClientProvider>,
  );
  return { onInvited, user: userEvent.setup() };
}

const conflict = (code: string, emails: string[]) =>
  http.post(`*/api/organizations/${ORG_ID}/invitations`, () =>
    HttpResponse.json(
      { statusCode: 409, error: 'Conflict', message: code, code, details: { emails } },
      { status: 409 },
    ),
  );

describe('InviteMembersForm', () => {
  it('sends every address of the field with the chosen role and reports success', async () => {
    let body: unknown;
    server.use(
      http.post(`*/api/organizations/${ORG_ID}/invitations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json([], { status: 201 });
      }),
    );
    const { user, onInvited } = setup();
    await user.type(
      screen.getByLabelText('Адреса коллег'),
      'boris@example.com, vera@example.com{Enter}gleb@example.com',
    );
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    await waitFor(() => expect(onInvited).toHaveBeenCalled());
    expect(body).toEqual({
      emails: ['boris@example.com', 'vera@example.com', 'gleb@example.com'],
      role: 'member',
    });
  });

  it('lets the user choose the admin role', async () => {
    let body: unknown;
    server.use(
      http.post(`*/api/organizations/${ORG_ID}/invitations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json([], { status: 201 });
      }),
    );
    const { user, onInvited } = setup();
    await user.type(screen.getByLabelText('Адреса коллег'), 'boris@example.com');
    await user.click(screen.getByRole('combobox', { name: 'Роль' }));
    await user.click(await screen.findByRole('option', { name: 'Администратор' }));
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    await waitFor(() => expect(onInvited).toHaveBeenCalled());
    expect(body).toEqual({ emails: ['boris@example.com'], role: 'admin' });
  });

  it('asks for at least one address', async () => {
    const { user, onInvited } = setup();
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(await screen.findByText('Введите хотя бы один адрес')).toBeInTheDocument();
    expect(onInvited).not.toHaveBeenCalled();
  });

  it('names the addresses that are not emails and sends nothing', async () => {
    const { user, onInvited } = setup();
    await user.type(screen.getByLabelText('Адреса коллег'), 'boris@example.com, not-an-email');
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(await screen.findByText('Проверьте адреса: not-an-email')).toBeInTheDocument();
    expect(onInvited).not.toHaveBeenCalled();
  });

  it('lists the addresses of people who are already members', async () => {
    server.use(conflict('ALREADY_MEMBER', ['boris@example.com']));
    const { user, onInvited } = setup();
    await user.type(screen.getByLabelText('Адреса коллег'), 'boris@example.com');
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(
      await screen.findByText('Уже состоят в организации: boris@example.com'),
    ).toBeInTheDocument();
    expect(onInvited).not.toHaveBeenCalled();
  });

  it('lists the addresses that are already invited', async () => {
    server.use(conflict('ALREADY_INVITED', ['vera@example.com', 'gleb@example.com']));
    const { user } = setup();
    await user.type(screen.getByLabelText('Адреса коллег'), 'vera@example.com, gleb@example.com');
    await user.click(screen.getByRole('button', { name: 'Пригласить' }));

    expect(
      await screen.findByText('Уже приглашены: vera@example.com, gleb@example.com'),
    ).toBeInTheDocument();
  });

  it('renders extra actions next to the submit button', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Пропустить' })).toBeInTheDocument();
  });
});
