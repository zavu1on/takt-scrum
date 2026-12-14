import { describe, expect, it } from 'vitest';
import { ScrumRoles } from '../../domain/project-access.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import {
  LastProjectLeadError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
} from '../../domain/projects.errors.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import {
  type ProjectMemberExit,
  ProjectMemberExitHandlers,
} from '../project-member-exit-handlers.js';
import { ChangeProjectMemberUseCase } from './change-project-member.use-case.js';

describe('ChangeProjectMemberUseCase', () => {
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
    directory.add('org-1', { membershipId: 'anna', name: 'Анна' });
    directory.add('org-1', { membershipId: 'vera', name: 'Вера', userId: 'user-vera' });
    directory.add('org-1', { membershipId: 'gleb', name: 'Глеб' });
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
      useCase: new ChangeProjectMemberUseCase(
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

  it('changes the role and the scrum role of a member and returns it with the user data', async () => {
    const { projects, useCase } = await setup();

    const view = await useCase.execute({
      ...command,
      role: ProjectRoles.Viewer,
      scrumRole: ScrumRoles.ProductOwner,
    });

    expect(view.info.name).toBe('Вера');
    expect(view.member).toMatchObject({
      role: ProjectRoles.Viewer,
      scrumRole: ScrumRoles.ProductOwner,
    });
    expect((await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('vera')?.role).toBe(
      ProjectRoles.Viewer,
    );
  });

  it('notifies the exit handlers when a member is demoted to Viewer', async () => {
    const { projects, recorded, useCase } = await setup();
    const project = await projects.findByKey('org-1', 'TKT');

    await useCase.execute({ ...command, role: ProjectRoles.Viewer });

    expect(recorded).toEqual([
      {
        organizationId: 'org-1',
        projectId: project?.id,
        userIds: ['user-vera'],
        actorUserId: 'user-anna',
      },
    ]);
  });

  it('does not notify the exit handlers when only the scrum role changes', async () => {
    const { recorded, useCase } = await setup();

    await useCase.execute({ ...command, scrumRole: ScrumRoles.Developer });

    expect(recorded).toEqual([]);
  });

  it('does not notify the exit handlers when a member is promoted to Lead', async () => {
    const { recorded, useCase } = await setup();

    await useCase.execute({ ...command, role: ProjectRoles.Lead });

    expect(recorded).toEqual([]);
  });

  it('fails the change when an exit handler fails', async () => {
    const { exits, useCase } = await setup();
    exits.register(() => Promise.reject(new Error('handler failed')));

    await expect(useCase.execute({ ...command, role: ProjectRoles.Viewer })).rejects.toThrow(
      'handler failed',
    );
  });

  it('clears the scrum role with null', async () => {
    const { useCase } = await setup();
    await useCase.execute({ ...command, scrumRole: ScrumRoles.Developer });

    const view = await useCase.execute({ ...command, scrumRole: null });

    expect(view.member.scrumRole).toBeNull();
  });

  it('refuses a membership that is not a member of the project', async () => {
    const { useCase } = await setup();

    await expect(
      useCase.execute({ ...command, membershipId: 'gleb', role: ProjectRoles.Viewer }),
    ).rejects.toThrow(ProjectMemberNotFoundError);
  });

  it('refuses to demote the last Lead', async () => {
    const { projects, useCase } = await setup();

    await expect(
      useCase.execute({ ...command, membershipId: 'anna', role: ProjectRoles.Member }),
    ).rejects.toThrow(LastProjectLeadError);
    expect((await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('anna')?.role).toBe(
      ProjectRoles.Lead,
    );
  });

  it('throws ProjectNotFoundError for an unknown key', async () => {
    const { useCase } = await setup();

    await expect(
      useCase.execute({ ...command, key: 'NOPE', role: ProjectRoles.Viewer }),
    ).rejects.toThrow(ProjectNotFoundError);
  });
});
