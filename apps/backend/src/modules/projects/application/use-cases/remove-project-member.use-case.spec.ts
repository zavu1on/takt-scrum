import { describe, expect, it } from 'vitest';
import { ProjectRoles } from '../../domain/project-roles.js';
import {
  LastProjectLeadError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
} from '../../domain/projects.errors.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { RemoveProjectMemberUseCase } from './remove-project-member.use-case.js';

describe('RemoveProjectMemberUseCase', () => {
  const setup = async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(
      aProject({
        organizationId: 'org-1',
        key: 'TKT',
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'vera', role: ProjectRoles.Member }),
        ],
      }),
    );
    return {
      projects,
      useCase: new RemoveProjectMemberUseCase(projects, new ImmediateUnitOfWork()),
    };
  };
  const command = { organizationId: 'org-1', key: 'TKT', membershipId: 'vera' };

  it('removes a member from the project', async () => {
    const { projects, useCase } = await setup();

    await useCase.execute(command);

    expect(
      (await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('vera'),
    ).toBeUndefined();
  });

  it('refuses a membership that is not a member of the project', async () => {
    const { useCase } = await setup();

    await expect(useCase.execute({ ...command, membershipId: 'gleb' })).rejects.toThrow(
      ProjectMemberNotFoundError,
    );
  });

  it('refuses to remove the last Lead', async () => {
    const { projects, useCase } = await setup();

    await expect(useCase.execute({ ...command, membershipId: 'anna' })).rejects.toThrow(
      LastProjectLeadError,
    );
    expect((await projects.findByKey('org-1', 'TKT'))?.members).toHaveLength(2);
  });

  it('throws ProjectNotFoundError for an unknown key', async () => {
    const { useCase } = await setup();

    await expect(useCase.execute({ ...command, key: 'NOPE' })).rejects.toThrow(
      ProjectNotFoundError,
    );
  });
});
