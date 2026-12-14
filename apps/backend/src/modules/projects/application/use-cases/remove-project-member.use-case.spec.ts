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
import { ProjectMemberExitHandlers } from '../project-member-exit-handlers.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import type { ProjectMemberExit } from '../project-member-exit-handlers.js';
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
    const directory = new FakeOrganizationMemberDirectory();
    directory.add('org-1', { membershipId: 'anna', userId: 'user-anna' });
    directory.add('org-1', { membershipId: 'vera', userId: 'user-vera' });
    const exits = new ProjectMemberExitHandlers();
    const recorded: ProjectMemberExit[] = [];
    exits.register((exit) => {
      recorded.push(exit);
      return Promise.resolve();
    });
    return {
      projects,
      exits,
      recorded,
      useCase: new RemoveProjectMemberUseCase(
        projects,
        directory,
        exits,
        new ImmediateUnitOfWork(),
      ),
    };
  };
  const command = {
    organizationId: 'org-1',
    actorMembershipId: 'anna',
    actorUserId: 'user-anna',
    key: 'TKT',
    membershipId: 'vera',
  };

  it('notifies the exit handlers with the user of the removed member', async () => {
    const { projects, recorded, useCase } = await setup();
    const project = await projects.findByKey('org-1', 'TKT');

    await useCase.execute(command);

    expect(recorded).toEqual([
      {
        organizationId: 'org-1',
        projectId: project?.id,
        userIds: ['user-vera'],
        actorUserId: 'user-anna',
      },
    ]);
  });

  it('fails the removal when an exit handler fails', async () => {
    const { exits, useCase } = await setup();
    exits.register(() => Promise.reject(new Error('handler failed')));

    await expect(useCase.execute(command)).rejects.toThrow('handler failed');
  });

  it('does not notify the exit handlers when the removal is refused', async () => {
    const { recorded, useCase } = await setup();

    await expect(useCase.execute({ ...command, membershipId: 'anna' })).rejects.toThrow(
      LastProjectLeadError,
    );

    expect(recorded).toEqual([]);
  });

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
