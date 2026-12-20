import { beforeEach, describe, expect, it } from 'vitest';
import { ProjectRoles } from '../../domain/project-roles.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { CheckProjectAssigneeUseCase } from './check-project-assignee.use-case.js';

describe('CheckProjectAssigneeUseCase', () => {
  let directory: FakeOrganizationMemberDirectory;
  let check: CheckProjectAssigneeUseCase;

  beforeEach(async () => {
    directory = new FakeOrganizationMemberDirectory();
    const projects = new InMemoryProjectRepository();
    check = new CheckProjectAssigneeUseCase(projects, directory);
    directory.add('org-1', { membershipId: 'anna', userId: 'user-anna' });
    directory.add('org-1', { membershipId: 'gleb', userId: 'user-gleb' });
    directory.add('org-1', { membershipId: 'dina', userId: 'user-dina' });
    directory.add('org-1', { membershipId: 'boris', userId: 'user-boris' });
    directory.add('org-1', { membershipId: 'vera', userId: 'user-vera' });
    directory.add('org-2', { membershipId: 'olga', userId: 'user-olga' });
    await projects.add(
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'gleb', role: ProjectRoles.Member }),
          aProjectMember({ membershipId: 'dina', role: ProjectRoles.Viewer }),
        ],
      }),
    );
  });

  const eligible = (userId: string) =>
    check.execute({ organizationId: 'org-1', projectId: 'project-1', userId });

  it('accepts a Member of the project', async () => {
    expect(await eligible('user-gleb')).toBe(true);
  });

  it('accepts a Lead of the project', async () => {
    expect(await eligible('user-anna')).toBe(true);
  });

  it('rejects a Viewer of the project', async () => {
    expect(await eligible('user-dina')).toBe(false);
  });

  it('rejects an organization member who is not in the project, even an Owner', async () => {
    expect(await eligible('user-boris')).toBe(false);
    expect(await eligible('user-vera')).toBe(false);
  });

  it('rejects a user of another organization', async () => {
    expect(await eligible('user-olga')).toBe(false);
  });

  it('rejects a project of another organization', async () => {
    expect(
      await check.execute({ organizationId: 'org-2', projectId: 'project-1', userId: 'user-olga' }),
    ).toBe(false);
  });
});
