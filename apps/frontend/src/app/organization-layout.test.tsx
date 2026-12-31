import { afterEach, describe, expect, it } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { incomingInvitationsAre } from '@/test/invitations';
import { activeSprintsAre } from '@/test/sprints';
import { myIssuesAre } from '@/test/issues';
import { projectsAre } from '@/test/projects';
import { makeUser, meAs, meAsGuest } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

describe('OrganizationLayout', () => {
  it('shows the name of an organization of the user as the heading', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
    );
    renderWithProviders('/o/acme');
    expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
  });

  it('shows "not found" with a link to the root for a foreign slug', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
    );
    renderWithProviders('/o/beta');
    expect(
      await screen.findByRole('heading', { name: 'Организация не найдена' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
  });

  it('sends a guest to login', async () => {
    server.use(meAsGuest());
    const { router } = renderWithProviders('/o/acme');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?redirectTo=%2Fo%2Facme');
  });
});

describe('the place of the sidebar', () => {
  let restoreViewport = () => {};
  afterEach(() => restoreViewport());

  it('is taken while the organizations load on a wide screen', async () => {
    restoreViewport = setViewportWidth(1280);
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const visits: string[] = [];
    server.use(
      meAs(makeUser()),
      http.get('*/api/organizations', async () => {
        await released;
        return HttpResponse.json([acme]);
      }),
      visitsAccepted((id) => visits.push(id)),
    );
    renderWithProviders('/o/acme');

    const placeholder = await screen.findByRole('complementary');
    expect(placeholder).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('navigation', { name: 'Организация' })).toBeNull();

    act(() => release());

    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    expect(screen.getByRole('complementary')).toContainElement(nav);
    // The visit is sent after the render. Left alone it would reach the handlers of the next test.
    await vi.waitFor(() => expect(visits).toEqual([acme.id]));
  });
});

describe('record organization visit', () => {
  it('sends a visit for the opened organization', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const visits: string[] = [];
    server.use(
      meAs(makeUser()),
      organizationsAre([acme]),
      visitsAccepted((id) => visits.push(id)),
    );
    renderWithProviders('/o/acme');
    await screen.findByRole('heading', { name: 'Acme' });
    await vi.waitFor(() => expect(visits).toEqual([acme.id]));
  });

  it('sends a new visit when the user moves to another organization, and none for a foreign slug', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });
    const visits: string[] = [];
    server.use(
      meAs(makeUser()),
      organizationsAre([acme, beta]),
      visitsAccepted((id) => visits.push(id)),
    );
    const { router } = renderWithProviders('/o/acme');
    await screen.findByRole('heading', { name: 'Acme' });
    await router.navigate('/o/beta');
    await screen.findByRole('heading', { name: 'Beta' });
    await router.navigate('/o/nope');
    await screen.findByRole('heading', { name: 'Организация не найдена' });
    await vi.waitFor(() => expect(visits).toEqual([acme.id, beta.id]));
  });

  it('reloads the organization list after the visit, so the visited one comes first', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });
    let order = [acme, beta];
    let lists = 0;
    server.use(
      meAs(makeUser()),
      http.get('*/api/organizations', () => {
        lists += 1;
        return HttpResponse.json(order);
      }),
      visitsAccepted((id) => {
        order = id === beta.id ? [beta, acme] : [acme, beta];
      }),
    );
    const { queryClient } = renderWithProviders('/o/beta');
    await screen.findByRole('heading', { name: 'Beta' });
    await vi.waitFor(() => expect(lists).toBeGreaterThan(1));
    await vi.waitFor(() =>
      expect(
        (queryClient.getQueryData(['organizations', 'list']) as { slug: string }[])[0]?.slug,
      ).toBe('beta'),
    );
  });
});

describe('the menu of the switcher and the history', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(1280);
  });
  afterEach(() => reset());

  it('does not open again after «Back» and «Forward»', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      incomingInvitationsAre([]),
      visitsAccepted(),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      organizationDetailIs(
        makeOrganizationDetail(makeOrganizationItem({ name: 'Acme', slug: 'acme' })),
      ),
      projectsAre([]),
      myIssuesAre([]),
      activeSprintsAre([]),
    );
    const { router } = renderWithProviders('/o/acme');
    await screen.findByRole('button', { name: 'Acme' });
    await act(() => router.navigate('/o/acme/projects'));
    await screen.findByRole('button', { name: 'Acme' });
    await userEvent.keyboard('o');
    await screen.findByRole('menu');

    await act(() => router.navigate(-1));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await act(() => router.navigate(1));

    expect(router.state.location.pathname).toBe('/o/acme/projects');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
