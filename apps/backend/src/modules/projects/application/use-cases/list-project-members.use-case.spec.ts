import { describe, expect, it } from 'vitest';
import { ProjectRoles } from '../../domain/project-roles.js';
import { ScrumRoles } from '../../domain/project-access.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { ListProjectMembersUseCase } from './list-project-members.use-case.js';

describe('ListProjectMembersUseCase', () => {
  const setup = () => {
    const directory = new FakeOrganizationMemberDirectory();
    return { directory, useCase: new ListProjectMembersUseCase(directory) };
  };

  it('lists the members with the data of their users, Lead first, then Member, then Viewer, then by name', async () => {
    const { directory, useCase } = setup();
    directory.add('org-1', { membershipId: 'anna', name: 'Анна', email: 'anna@acme.io' });
    directory.add('org-1', { membershipId: 'vera', name: 'Вера', avatarUrl: '/api/avatars/v' });
    directory.add('org-1', { membershipId: 'gleb', name: 'Глеб' });
    directory.add('org-1', { membershipId: 'boris', name: 'Борис' });
    directory.add('org-1', { membershipId: 'dina', name: 'Дина' });
    const project = aProject({
      members: [
        aProjectMember({ membershipId: 'dina', role: ProjectRoles.Viewer }),
        aProjectMember({ membershipId: 'gleb', role: ProjectRoles.Member }),
        aProjectMember({
          membershipId: 'vera',
          role: ProjectRoles.Member,
          scrumRole: ScrumRoles.Developer,
        }),
        aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
        aProjectMember({ membershipId: 'boris', role: ProjectRoles.Viewer }),
      ],
    });

    const views = await useCase.execute({ project, actorMembershipId: 'anna' });

    expect(views.map((view) => view.info.name)).toEqual(['Анна', 'Вера', 'Глеб', 'Борис', 'Дина']);
    expect(views[1]).toMatchObject({
      member: { role: ProjectRoles.Member, scrumRole: ScrumRoles.Developer },
      info: { membershipId: 'vera', avatarUrl: '/api/avatars/v' },
    });
    expect(views[0]!.info.email).toBe('anna@acme.io');
  });

  it('does not list an organization member who is outside the project', async () => {
    const { directory, useCase } = setup();
    directory.add('org-1', { membershipId: 'membership-1', name: 'Анна' });
    directory.add('org-1', { membershipId: 'boris', name: 'Борис' });

    const views = await useCase.execute({
      project: aProject(),
      actorMembershipId: 'boris',
    });

    expect(views.map((view) => view.info.membershipId)).toEqual(['membership-1']);
  });

  it('drops a member row whose membership is no longer active in the organization', async () => {
    const { directory, useCase } = setup();
    directory.add('org-1', { membershipId: 'membership-1', name: 'Анна' });
    const project = aProject({
      members: [
        aProjectMember({ membershipId: 'membership-1', role: ProjectRoles.Lead }),
        aProjectMember({ membershipId: 'removed' }),
      ],
    });

    const views = await useCase.execute({ project, actorMembershipId: 'membership-1' });

    expect(views.map((view) => view.info.membershipId)).toEqual(['membership-1']);
  });
});
