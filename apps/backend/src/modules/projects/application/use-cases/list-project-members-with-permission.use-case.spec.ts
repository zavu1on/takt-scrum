import { beforeEach, describe, expect, it } from 'vitest';
import { AccessOrganizationRoles, ProjectPermissions } from '../../domain/project-access.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { ListProjectMembersWithPermissionUseCase } from './list-project-members-with-permission.use-case.js';

describe('ListProjectMembersWithPermissionUseCase', () => {
  let projects: InMemoryProjectRepository;
  let directory: FakeOrganizationMemberDirectory;
  let useCase: ListProjectMembersWithPermissionUseCase;

  beforeEach(() => {
    projects = new InMemoryProjectRepository();
    directory = new FakeOrganizationMemberDirectory();
    useCase = new ListProjectMembersWithPermissionUseCase(projects, directory);
  });

  /** Names of the members of `TKT` who may check in. */
  const namesWithCheckIn = async () => {
    const found = await useCase.execute({
      organizationId: 'org-1',
      actorMembershipId: 'anna',
      projectKey: 'TKT',
      permission: ProjectPermissions.CheckIn,
    });
    return found.map((view) => view.info.name);
  };

  it('lists the Lead and the Members of the project by name', async () => {
    directory.add('org-1', { membershipId: 'anna', name: 'Анна' });
    directory.add('org-1', { membershipId: 'boris', name: 'Борис' });
    directory.add('org-1', { membershipId: 'vera', name: 'Вера' });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'vera' }),
          aProjectMember({ membershipId: 'boris' }),
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
        ],
      }),
    );

    expect(await namesWithCheckIn()).toEqual(['Анна', 'Борис', 'Вера']);
  });

  it('does not list a Viewer of the project', async () => {
    directory.add('org-1', { membershipId: 'anna', name: 'Анна' });
    directory.add('org-1', { membershipId: 'gleb', name: 'Глеб' });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'gleb', role: ProjectRoles.Viewer }),
        ],
      }),
    );

    expect(await namesWithCheckIn()).toEqual(['Анна']);
  });

  it('lists an Admin of the organization who is a Viewer of the project', async () => {
    directory.add('org-1', {
      membershipId: 'vera',
      name: 'Вера',
      organizationRole: AccessOrganizationRoles.Admin,
    });
    await projects.add(
      aProject({
        members: [aProjectMember({ membershipId: 'vera', role: ProjectRoles.Viewer })],
      }),
    );

    expect(await namesWithCheckIn()).toEqual(['Вера']);
  });

  it('does not list an Admin of the organization who is outside the project', async () => {
    directory.add('org-1', { membershipId: 'anna', name: 'Анна' });
    directory.add('org-1', {
      membershipId: 'vera',
      name: 'Вера',
      organizationRole: AccessOrganizationRoles.Admin,
    });
    await projects.add(
      aProject({
        members: [aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead })],
      }),
    );

    expect(await namesWithCheckIn()).toEqual(['Анна']);
  });

  it('does not list a member whose membership is no longer active', async () => {
    directory.add('org-1', { membershipId: 'anna', name: 'Анна' });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'removed' }),
        ],
      }),
    );

    expect(await namesWithCheckIn()).toEqual(['Анна']);
  });

  it('refuses a key that no project of the organization has', async () => {
    await expect(namesWithCheckIn()).rejects.toThrow(ProjectNotFoundError);
  });
});
