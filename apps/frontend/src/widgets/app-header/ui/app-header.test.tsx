import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { projectsAre } from '@/test/projects';
import { makeUser, meAs, meAsGuest } from '@/test/users';
import { resizeViewport, setViewportWidth } from '@/test/viewport';

describe('AppHeader', () => {
  it('has a logo link named Takt that leads to the root', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/onboarding');
    const link = await screen.findByRole('link', { name: 'Takt' });
    expect(link).toHaveAttribute('href', '/');
  });

  it('opens the last visited organization from the logo on the profile page', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
    );
    const { router } = renderWithProviders('/me/profile');
    await userEvent.click(await screen.findByRole('link', { name: 'Takt' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
  });

  it('opens the user menu with the name, email, settings, theme and sign-out', async () => {
    server.use(meAs(makeUser({ name: 'Анна', email: 'anna@example.com' })));
    renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Анна')).toBeInTheDocument();
    expect(within(menu).getByText('anna@example.com')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Настройки' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Горячие клавиши' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitemradio', { name: 'Светлая тема' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Выйти' })).toBeInTheDocument();
  });

  it.each([['Enter'], ['ArrowDown']])(
    'opens the menu with %s from the trigger and focuses the first item',
    async (key) => {
      server.use(meAs(makeUser()));
      renderWithProviders('/onboarding');
      const trigger = await screen.findByRole('button', { name: 'Анна' });
      trigger.focus();
      await userEvent.keyboard(`{${key}}`);

      expect(await screen.findByRole('menu')).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Настройки' })).toHaveFocus();
    },
  );

  it('moves focus through the menu items with the arrow keys and closes on Escape', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/onboarding');
    const trigger = await screen.findByRole('button', { name: 'Анна' });
    trigger.focus();
    await userEvent.keyboard('{Enter}{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Горячие клавиши' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Светлая тема' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('opens the profile settings from the menu', async () => {
    server.use(meAs(makeUser()));
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Настройки' }));
    expect(router.state.location.pathname).toBe('/me/profile');
  });

  it('switches the theme from the menu and saves it in the profile', async () => {
    const bodies: unknown[] = [];
    server.use(
      meAs(makeUser()),
      http.patch('*/api/me', async ({ request }) => {
        const body = (await request.json()) as object;
        bodies.push(body);
        return HttpResponse.json({ ...makeUser(), ...body });
      }),
    );
    renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Тёмная тема' }));
    expect(document.documentElement).toHaveClass('dark');
    await vi.waitFor(() => expect(bodies).toEqual([{ theme: 'dark' }]));
  });

  it('signs out from the menu, opens login and keeps guarding onboarding', async () => {
    let signOutCalls = 0;
    server.use(
      meAs(makeUser()),
      http.post('*/api/auth/sign-out', () => {
        signOutCalls += 1;
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Выйти' }));

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(signOutCalls).toBe(1);
    expect(router.state.location.pathname).toBe('/login');

    await router.navigate('/onboarding');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?redirectTo=%2Fonboarding');
  });
});

let restoreViewport: (() => void) | undefined;

afterEach(() => {
  restoreViewport?.();
  restoreViewport = undefined;
});

function openAt(route: string, width = 1280) {
  restoreViewport = setViewportWidth(width);
  server.use(
    meAs(makeUser({ name: 'Анна' })),
    organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
    visitsAccepted(),
    projectsAre([]),
  );
  return renderWithProviders(route);
}

describe('AppHeader search', () => {
  it('shows the search field on a page of an organization', async () => {
    openAt('/o/acme/projects');

    expect(await screen.findByRole('combobox', { name: 'Поиск задач' })).toBeInTheDocument();
  });

  it('shows no search field on the profile page', async () => {
    openAt('/me/profile');

    await screen.findByRole('button', { name: 'Анна' });
    expect(screen.queryByRole('combobox', { name: 'Поиск задач' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Поиск задач' })).not.toBeInTheDocument();
  });

  it('shows a button on a narrow screen that expands the field with the focus in it', async () => {
    openAt('/o/acme/projects', 390);

    expect(screen.queryByRole('combobox', { name: 'Поиск задач' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Поиск задач' }));

    const field = await screen.findByRole('combobox', { name: 'Поиск задач' });
    expect(field).toHaveFocus();
  });

  it('brings the logo and the user menu back when the screen grows while the field is expanded', async () => {
    openAt('/o/acme/projects', 390);
    await userEvent.click(await screen.findByRole('button', { name: 'Поиск задач' }));
    await screen.findByRole('combobox', { name: 'Поиск задач' });
    expect(screen.queryByRole('button', { name: 'Анна' })).not.toBeInTheDocument();

    act(() => resizeViewport(1280));

    expect(await screen.findByRole('button', { name: 'Анна' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Takt' })).toBeInTheDocument();
  });

  it('brings the user menu back when the user leaves the organization with the field expanded', async () => {
    const { router } = openAt('/o/acme/projects', 390);
    await userEvent.click(await screen.findByRole('button', { name: 'Поиск задач' }));
    await screen.findByRole('combobox', { name: 'Поиск задач' });

    await act(() => router.navigate('/me/profile'));

    expect(await screen.findByRole('button', { name: 'Анна' })).toBeInTheDocument();
  });
});

describe('AppHeader hotkey /', () => {
  let reset: () => void;
  afterEach(() => reset());

  function signedIn() {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      projectsAre([]),
    );
  }

  it('moves the focus into the empty search field', async () => {
    reset = setViewportWidth(1280);
    signedIn();
    renderWithProviders('/o/acme/projects');
    const field = await screen.findByRole('combobox', { name: 'Поиск задач' });

    await userEvent.keyboard('/');

    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
  });

  it('keeps the text typed before', async () => {
    reset = setViewportWidth(1280);
    signedIn();
    server.use(http.get('*/api/organizations/:orgId/issues/search', () => HttpResponse.json([])));
    renderWithProviders('/o/acme/projects');
    const field = await screen.findByRole('combobox', { name: 'Поиск задач' });
    await userEvent.type(field, 'вход');
    await userEvent.click(document.body);

    await userEvent.keyboard('/');

    expect(field).toHaveFocus();
    expect(field).toHaveValue('вход');
  });

  it('expands the field on a narrow screen', async () => {
    reset = setViewportWidth(390);
    signedIn();
    renderWithProviders('/o/acme/projects');
    await screen.findByRole('button', { name: 'Поиск задач' });

    await userEvent.keyboard('/');

    const field = screen.getByRole('combobox', { name: 'Поиск задач' });
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
  });
});
