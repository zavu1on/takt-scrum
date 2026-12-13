import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import { organizationSettingsServer } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

const fileInput = () => screen.getByTestId('organization-logo-file-input');
const png = () => new File(['png'], 'logo.png', { type: 'image/png' });

async function openSettings(role: 'owner' | 'admin' | 'member' = 'owner') {
  const state = organizationSettingsServer(role);
  restoreViewport = setViewportWidth(1280);
  const { container } = renderWithProviders('/o/acme/settings/general');
  await screen.findByLabelText('Название');
  return { ...state, container };
}

function apiError(status: number, code: string) {
  return HttpResponse.json({ statusCode: status, error: 'Error', message: code, code }, { status });
}

describe('changing the organization logo', () => {
  it('uploads the picture and shows the new logo in the card and in the switcher', async () => {
    const { container, ...state } = await openSettings('admin');
    let upload = '';
    server.use(
      http.put('*/api/organizations/:orgId/logo', async ({ request }) => {
        upload = `${request.headers.get('content-type')}\n${await request.text()}`;
        state.setDetail({ ...state.getDetail(), logoUrl: '/api/organization-logos/new-id' });
        return HttpResponse.json(state.getDetail());
      }),
    );

    await userEvent.upload(fileInput(), png());

    expect(await screen.findByText('Логотип обновлён')).toBeInTheDocument();
    expect(upload).toMatch(/^multipart\/form-data/);
    expect(upload).toContain('name="file"');
    expect(await screen.findByRole('img', { name: 'Acme' })).toHaveAttribute(
      'src',
      '/api/organization-logos/new-id',
    );
    // The sidebar switcher shows the same logo as decoration.
    await vi.waitFor(() => {
      const sources = Array.from(container.querySelectorAll('img'), (img) =>
        img.getAttribute('src'),
      );
      expect(sources).toEqual(['/api/organization-logos/new-id', '/api/organization-logos/new-id']);
    });
  });

  it.each([
    ['a GIF', new File(['gif'], 'logo.gif', { type: 'image/gif' })],
    ['a 6 MB file', new File([new Uint8Array(6 * 1024 * 1024)], 'big.png', { type: 'image/png' })],
  ])('rejects %s before any request', async (_, file) => {
    await openSettings();
    await userEvent.setup({ applyAccept: false }).upload(fileInput(), file);
    expect(await screen.findByText('Выберите JPEG, PNG или WebP до 5 МБ')).toBeInTheDocument();
  });

  it.each([
    [413, 'LOGO_TOO_LARGE', 'Файл слишком большой. Выберите JPEG, PNG или WebP до 5 МБ'],
    [400, 'LOGO_INVALID_IMAGE', 'Не удалось обработать изображение. Попробуйте другой файл'],
    [500, 'INTERNAL', 'Не удалось загрузить логотип. Попробуйте ещё раз'],
  ])('explains the answer %s %s of the server', async (status, code, text) => {
    await openSettings();
    server.use(http.put('*/api/organizations/:orgId/logo', () => apiError(status, code)));
    await userEvent.upload(fileInput(), png());
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('removes the logo after a confirmation', async () => {
    const state = organizationSettingsServer('owner');
    state.setDetail({ ...state.getDetail(), logoUrl: '/api/organization-logos/old-id' });
    restoreViewport = setViewportWidth(1280);
    const { container } = renderWithProviders('/o/acme/settings/general');
    server.use(
      http.delete('*/api/organizations/:orgId/logo', () => {
        state.setDetail({ ...state.getDetail(), logoUrl: null });
        return HttpResponse.json(state.getDetail());
      }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Удалить логотип' }));
    expect(container.querySelector('img')).not.toBeNull();
    const dialog = await screen.findByRole('alertdialog', { name: 'Удалить логотип?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Удалить логотип' })).not.toBeInTheDocument();
  });

  it('offers no logo controls to a member', async () => {
    await openSettings('member');
    expect(screen.queryByRole('button', { name: 'Загрузить логотип' })).not.toBeInTheDocument();
    expect(screen.getByText('Логотип')).toBeInTheDocument();
  });
});
