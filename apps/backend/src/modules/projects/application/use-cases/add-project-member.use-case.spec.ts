import { describe, expect, it } from 'vitest';
import { ScrumRoles } from '../../domain/project-access.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import {
  AlreadyProjectMemberError,
  OrganizationMemberNotFoundError,
  ProjectNotFoundError,
} from '../../domain/projects.errors.js';
import { FakeOrganizationMemberDirectory } from '../../testing/fake-organization-member-directory.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject } from '../../testing/project.factory.js';
import { AddProjectMemberUseCase } from './add-project-member.use-case.js';

const NOW = new Date('2026-12-14T08:00:00Z');

describe('AddProjectMemberUseCase', () => {
  const setup = async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(aProject({ organizationId: 'org-1', key: 'TKT' }));
    const directory = new FakeOrganizationMemberDirectory();
    directory.add('org-1', { membershipId: 'membership-1', name: 'Анна' });
    directory.add('org-1', { membershipId: 'vera', name: 'Вера', email: 'vera@acme.io' });
    directory.add('org-2', { membershipId: 'dina', name: 'Дина' });
    const useCase = new AddProjectMemberUseCase(
      projects,
      directory,
      new ImmediateUnitOfWork(),
      new FixedClock(NOW),
    );
    return { projects, useCase };
  };
  const command = {
    organizationId: 'org-1',
    actorMembershipId: 'membership-1',
    key: 'TKT',
    membershipId: 'vera',
    role: ProjectRoles.Member,
    scrumRole: ScrumRoles.ScrumMaster,
  };

  it('adds an active member of the organization and returns it with the user data', async () => {
    const { projects, useCase } = await setup();

    const view = await useCase.execute(command);

    expect(view.info).toMatchObject({ name: 'Вера', email: 'vera@acme.io' });
    expect(view.member).toMatchObject({
      membershipId: 'vera',
      role: ProjectRoles.Member,
      scrumRole: ScrumRoles.ScrumMaster,
      addedAt: NOW,
    });
    const stored = await projects.findByKey('org-1', 'TKT');
    expect(stored?.memberByMembershipId('vera')).toBeDefined();
  });

  it('refuses a membership that is not active in the organization', async () => {
    const { projects, useCase } = await setup();

    await expect(useCase.execute({ ...command, membershipId: 'removed' })).rejects.toThrow(
      OrganizationMemberNotFoundError,
    );
    expect((await projects.findByKey('org-1', 'TKT'))?.members).toHaveLength(1);
  });

  it('refuses a membership of another organization', async () => {
    const { projects, useCase } = await setup();

    await expect(useCase.execute({ ...command, membershipId: 'dina' })).rejects.toThrow(
      OrganizationMemberNotFoundError,
    );
    expect(
      (await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('dina'),
    ).toBeUndefined();
  });

  it('refuses a member who is already in the project and keeps the role', async () => {
    const { projects, useCase } = await setup();
    await useCase.execute(command);

    await expect(
      useCase.execute({ ...command, role: ProjectRoles.Lead, scrumRole: null }),
    ).rejects.toThrow(AlreadyProjectMemberError);
    expect((await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('vera')?.role).toBe(
      ProjectRoles.Member,
    );
  });

  it('throws ProjectNotFoundError for an unknown key', async () => {
    const { useCase } = await setup();

    await expect(useCase.execute({ ...command, key: 'NOPE' })).rejects.toThrow(
      ProjectNotFoundError,
    );
  });
});
