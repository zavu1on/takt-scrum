import { beforeEach, describe, expect, it } from 'vitest';
import { ProjectRoles } from '../../domain/project-roles.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { FilterProjectMembersUseCase } from './filter-project-members.use-case.js';

describe('FilterProjectMembersUseCase', () => {
  let filter: FilterProjectMembersUseCase;

  beforeEach(async () => {
    const directory = new FakeOrganizationMemberDirectory();
    const projects = new InMemoryProjectRepository();
    filter = new FilterProjectMembersUseCase(projects, directory);
    directory.add('org-1', { membershipId: 'anna', userId: 'user-anna' });
    directory.add('org-1', { membershipId: 'vera', userId: 'user-vera' });
    directory.add('org-1', { membershipId: 'dina', userId: 'user-dina' });
    directory.add('org-1', { membershipId: 'boris', userId: 'user-boris' });
    directory.add('org-2', { membershipId: 'olga', userId: 'user-olga' });
    // Gleb is a project member but has left the organization: no active membership.
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'vera', role: ProjectRoles.Member }),
          aProjectMember({ membershipId: 'dina', role: ProjectRoles.Viewer }),
          aProjectMember({ membershipId: 'gleb', role: ProjectRoles.Member }),
        ],
      }),
    );
  });

  const among = (userIds: string[], organizationId = 'org-1') =>
    filter.execute({ organizationId, projectId: 'project-1', userIds });

  it('keeps explicit members of any role in the order of the given ids', async () => {
    expect(await among(['user-dina', 'user-anna', 'user-vera'])).toEqual([
      'user-dina',
      'user-anna',
      'user-vera',
    ]);
  });

  it('drops an Owner who is not a member of the project', async () => {
    expect(await among(['user-boris', 'user-vera'])).toEqual(['user-vera']);
  });

  it('drops a member who left the organization', async () => {
    expect(await among(['user-gleb', 'user-anna'])).toEqual(['user-anna']);
  });

  it('drops a user of another organization', async () => {
    expect(await among(['user-olga', 'user-anna'])).toEqual(['user-anna']);
  });

  it('returns nobody for a project of another organization', async () => {
    expect(await among(['user-olga'], 'org-2')).toEqual([]);
  });

  it('returns each user once', async () => {
    expect(await among(['user-vera', 'user-vera'])).toEqual(['user-vera']);
  });
});
