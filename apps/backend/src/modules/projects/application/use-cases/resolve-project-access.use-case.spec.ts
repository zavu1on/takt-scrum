import { describe, expect, it } from 'vitest';
import { AccessOrganizationRoles } from '../../domain/project-access.js';
import { ProjectMember } from '../../domain/project-member.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject } from '../../testing/project.factory.js';
import { ResolveProjectAccessUseCase } from './resolve-project-access.use-case.js';

describe('ResolveProjectAccessUseCase', () => {
  const setup = async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(aProject({ organizationId: 'org-1', key: 'TKT' }));
    return new ResolveProjectAccessUseCase(projects);
  };
  const command = {
    organizationId: 'org-1',
    membershipId: 'membership-9',
    organizationRole: AccessOrganizationRoles.Member,
    key: 'TKT',
  };

  it('gives a member of the organization outside the project the Viewer role', async () => {
    const useCase = await setup();

    const { project, access } = await useCase.execute(command);

    expect(project.key.value).toBe('TKT');
    expect(access.role).toBe(ProjectRoles.Viewer);
  });

  it('uses the explicit role of a project member', async () => {
    const useCase = await setup();

    const { access } = await useCase.execute({ ...command, membershipId: 'membership-1' });

    expect(access.role).toBe(ProjectRoles.Lead);
  });

  it('reads the participation of the member from the project', async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(
      aProject({
        members: [
          ProjectMember.restore({
            id: 'pm-2',
            membershipId: 'membership-9',
            role: ProjectRoles.Member,
            scrumRole: null,
            addedAt: new Date('2026-12-01T09:00:00Z'),
          }),
        ],
      }),
    );

    const { access } = await new ResolveProjectAccessUseCase(projects).execute(command);

    expect(access.role).toBe(ProjectRoles.Member);
  });

  it('throws ProjectNotFoundError for an unknown key', async () => {
    const useCase = await setup();

    await expect(useCase.execute({ ...command, key: 'NOPE' })).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
  });

  it('does not find a project of another organization', async () => {
    const useCase = await setup();

    await expect(useCase.execute({ ...command, organizationId: 'org-2' })).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
  });
});
