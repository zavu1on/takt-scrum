import { beforeEach, describe, expect, it } from 'vitest';
import { AccessOrganizationRoles, ScrumRoles } from '../../domain/project-access.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { ListProjectMembersForShareUseCase } from './list-project-members-for-share.use-case.js';

describe('ListProjectMembersForShareUseCase', () => {
  let projects: InMemoryProjectRepository;
  let directory: FakeOrganizationMemberDirectory;
  let useCase: ListProjectMembersForShareUseCase;

  beforeEach(() => {
    projects = new InMemoryProjectRepository();
    directory = new FakeOrganizationMemberDirectory();
    useCase = new ListProjectMembersForShareUseCase(projects, directory);
  });

  /** The user, the role and the scrum role of each listed member of `project-1`. */
  const listed = async (projectId = 'project-1') => {
    const found = await useCase.execute({ organizationId: 'org-1', projectId });
    return found.map(({ info, member }) => [info.userId, member.role, member.scrumRole]);
  };

  it('gives the role and the scrum role of a Lead, a Member and a Viewer', async () => {
    directory.add('org-1', { membershipId: 'anna' });
    directory.add('org-1', { membershipId: 'vera' });
    directory.add('org-1', { membershipId: 'gleb' });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'vera', scrumRole: ScrumRoles.ScrumMaster }),
          aProjectMember({ membershipId: 'gleb', role: ProjectRoles.Viewer }),
        ],
      }),
    );

    expect(await listed()).toEqual([
      ['user-anna', ProjectRoles.Lead, null],
      ['user-vera', ProjectRoles.Member, ScrumRoles.ScrumMaster],
      ['user-gleb', ProjectRoles.Viewer, null],
    ]);
  });

  it('leaves out a member without an active membership and an Owner outside the project', async () => {
    directory.add('org-1', { membershipId: 'anna' });
    directory.add('org-1', {
      membershipId: 'oleg',
      organizationRole: AccessOrganizationRoles.Owner,
    });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'removed', role: ProjectRoles.Lead }),
        ],
      }),
    );

    expect(await listed()).toEqual([['user-anna', ProjectRoles.Lead, null]]);
  });

  it('gives nobody for a project that the organization does not have', async () => {
    directory.add('org-1', { membershipId: 'anna' });

    expect(await listed('project-unknown')).toEqual([]);
  });
});
