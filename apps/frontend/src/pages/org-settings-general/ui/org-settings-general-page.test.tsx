import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
import { organizationSettingsServer } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

async function openForm() {
  restoreViewport = setViewportWidth(1280);
  const view = renderWithProviders('/o/acme/settings/general');
  const name = await screen.findByLabelText('Название');
  return { ...view, name };
}

describe('OrgSettingsGeneralPage', () => {
  it('saves the new name and the switcher shows it', async () => {
    const { patches } = organizationSettingsServer('owner');
    const { name } = await openForm();
    await userEvent.clear(name);
    await userEvent.type(name, 'Acme Inc');
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Настройки сохранены')).toBeInTheDocument();
    expect(patches).toEqual([{ name: 'Acme Inc' }]);
    expect(await screen.findByRole('button', { name: /Acme Inc/ })).toBeInTheDocument();
  });

  it('warns about old links and opens the new address after saving a new slug', async () => {
    const { patches } = organizationSettingsServer('owner');
    const { router } = await openForm();
    const slug = await screen.findByLabelText('Адрес');
    expect(screen.queryByText(/Старые ссылки/)).not.toBeInTheDocument();
    await userEvent.clear(slug);
    await userEvent.type(slug, 'acme-inc');
    expect(
      await screen.findByText(/Старые ссылки на организацию перестанут работать/),
    ).toBeInTheDocument();
    expect(await screen.findByText('Адрес свободен')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme-inc/settings/general'),
    );
    expect(patches).toEqual([{ slug: 'acme-inc' }]);
    expect(await screen.findByLabelText('Название')).toHaveValue('Acme');
  });

  it('shows a taken slug with a suggestion and disables saving', async () => {
    organizationSettingsServer('owner', { busy: 'busy-2' });
    await openForm();
    const slug = await screen.findByLabelText('Адрес');
    await userEvent.clear(slug);
    await userEvent.type(slug, 'busy');

    expect(await screen.findByText('Адрес busy занят')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Использовать busy-2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('shows the values to a member without fields to edit and without a save button', async () => {
    organizationSettingsServer('member');
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/general');
    const name = await screen.findByLabelText('Название');
    expect(name).toHaveValue('Acme');
    expect(name).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Адрес')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Пн' })).toBeDisabled();
    expect(
      screen.getByRole('checkbox', { name: 'Участники могут создавать проекты' }),
    ).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });

  it('saves the changed working days', async () => {
    const { patches } = organizationSettingsServer('owner');
    await openForm();
    await userEvent.click(screen.getByRole('button', { name: 'Сб' }));
    expect(screen.getByRole('button', { name: 'Сб' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Настройки сохранены');
    expect(patches).toEqual([{ workingDays: [1, 2, 3, 4, 5, 6] }]);
  });
});
