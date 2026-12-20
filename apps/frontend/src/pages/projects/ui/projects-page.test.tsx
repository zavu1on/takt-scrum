import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { makeProject, projectsAre } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

function signedInAs(role: 'owner' | 'member', membersCanCreateProjects: boolean) {
  const item = makeOrganizationItem({ name: 'Acme', slug: 'acme', role });
  server.use(
    meAs(makeUser()),
    organizationsAre([item]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(item, { membersCanCreateProjects })),
    projectsAre([makeProject({ key: 'TKT', name: 'Takt' })]),
  );
}

describe('ProjectsPage', () => {
  it('shows the heading and the create button that opens the dialog', async () => {
    signedInAs('owner', false);
    renderWithProviders('/o/acme/projects');
    expect(await screen.findByRole('heading', { level: 1, name: 'Проекты' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Создать проект' }));
    expect(await screen.findByRole('dialog', { name: 'Новый проект' })).toBeInTheDocument();
  });

  it('has no create buttons for a member when the organization forbids it', async () => {
    signedInAs('member', false);
    renderWithProviders('/o/acme/projects');
    await within(await screen.findByRole('tabpanel')).findByRole('link', { name: /Takt/ });
    expect(screen.queryByRole('button', { name: 'Создать проект' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Проект' })).not.toBeInTheDocument();
  });

  it('has no create button on the empty state for such a member', async () => {
    signedInAs('member', false);
    server.use(projectsAre([]));
    renderWithProviders('/o/acme/projects');
    expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать проект' })).not.toBeInTheDocument();
  });

  it('gives a member the button when the organization allows it', async () => {
    signedInAs('member', true);
    renderWithProviders('/o/acme/projects');
    expect(await screen.findByRole('button', { name: 'Создать проект' })).toBeInTheDocument();
  });
});
