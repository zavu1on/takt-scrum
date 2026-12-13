import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

// jsdom has no canvas, so the real cropping is covered by e2e.
vi.mock('../lib/crop-image', () => ({
  cropImage: vi.fn<() => Promise<Blob>>(() =>
    Promise.resolve(new Blob(['cropped'], { type: 'image/webp' })),
  ),
}));

const fileInput = () => screen.getByTestId('avatar-file-input');
const png = () => new File(['png'], 'me.png', { type: 'image/png' });

describe('uploading an avatar', () => {
  it('crops the photo, uploads it and shows the new avatar in the section and in the menu', async () => {
    let upload = '';
    server.use(
      meAs(makeUser({ name: 'Анна' })),
      http.put('*/api/me/avatar', async ({ request }) => {
        // Node's fetch cannot read a jsdom Blob, so only the shape of the multipart body is checked here.
        upload = `${request.headers.get('content-type')}\n${await request.text()}`;
        return HttpResponse.json(makeUser({ name: 'Анна', avatarUrl: '/api/avatars/new-id' }));
      }),
    );
    renderWithProviders('/me/profile');

    await screen.findByLabelText('Имя');
    await userEvent.upload(fileInput(), png());
    const dialog = await screen.findByRole('dialog', { name: 'Новое фото' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Фото обновлено')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(upload).toMatch(/^multipart\/form-data/);
    expect(upload).toContain('name="file"');
    const photos = screen.getAllByRole('img', { name: 'Анна' });
    expect(photos.length).toBeGreaterThanOrEqual(2);
    for (const photo of photos) expect(photo).toHaveAttribute('src', '/api/avatars/new-id');
  });

  it.each([
    ['a GIF', new File(['gif'], 'me.gif', { type: 'image/gif' })],
    ['a 6 MB file', new File([new Uint8Array(6 * 1024 * 1024)], 'big.png', { type: 'image/png' })],
  ])('rejects %s before the dialog opens', async (_, file) => {
    server.use(meAs(makeUser()));
    renderWithProviders('/me/profile');

    await screen.findByLabelText('Имя');
    await userEvent.setup({ applyAccept: false }).upload(fileInput(), file);

    expect(await screen.findByText('Выберите JPEG, PNG или WebP до 5 МБ')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open and explains an image the server cannot process', async () => {
    server.use(
      meAs(makeUser()),
      http.put('*/api/me/avatar', () =>
        HttpResponse.json(
          {
            statusCode: 400,
            error: 'Bad Request',
            message: 'bad image',
            code: 'AVATAR_INVALID_IMAGE',
          },
          { status: 400 },
        ),
      ),
    );
    renderWithProviders('/me/profile');

    await screen.findByLabelText('Имя');
    await userEvent.upload(fileInput(), png());
    const dialog = await screen.findByRole('dialog', { name: 'Новое фото' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      await within(dialog).findByText('Не удалось обработать изображение. Попробуйте другой файл'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Новое фото' })).toBeInTheDocument();
  });

  it('closes the dialog without uploading when it is cancelled', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/me/profile');

    await screen.findByLabelText('Имя');
    await userEvent.upload(fileInput(), png());
    const dialog = await screen.findByRole('dialog', { name: 'Новое фото' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
