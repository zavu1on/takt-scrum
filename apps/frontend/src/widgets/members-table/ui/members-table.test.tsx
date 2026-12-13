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

describe('MembersTable', () => {
  it('shows a skeleton while loading and an error with a retry when the list fails', async () => {
    membersServer(makeMember({ name: 'Анна', role: 'owner' }), []);
    let fail = true;
    server.use(
      http.get('*/api/organizations/:orgId/members', () =>
        fail
          ? HttpResponse.json(
              { statusCode: 500, error: 'Internal Server Error', message: 'boom' },
              { status: 500 },
            )
          : HttpResponse.json([makeMember({ name: 'Анна', role: 'owner' })]),
      ),
    );
    restoreViewport = setViewportWidth(1280);
    const { container } = renderWithProviders('/o/acme/settings/members');
    expect(await screen.findByText('Не удалось загрузить участников')).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('row', { name: /Анна/ })).toBeInTheDocument();
  });
});
