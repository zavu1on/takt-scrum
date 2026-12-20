import { describe, expect, it } from 'vitest';
import { ProjectRoles } from '../../domain/project-roles.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject, aProjectMember } from '../../testing/project.factory.js';
import { RemoveDepartedMembersUseCase } from './remove-departed-members.use-case.js';

describe('RemoveDepartedMembersUseCase', () => {
  const lead = (membershipId: string) => aProjectMember({ membershipId, role: ProjectRoles.Lead });
  const setup = async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(
      aProject({
        id: 'tkt',
        organizationId: 'org-1',
        key: 'TKT',
        members: [lead('anna'), aProjectMember({ membershipId: 'vera' })],
      }),
    );
    await projects.add(
      aProject({
        id: 'web',
        organizationId: 'org-1',
        key: 'WEB',
        members: [lead('vera'), aProjectMember({ membershipId: 'boris' })],
      }),
    );
    await projects.add(
      aProject({
        id: 'other',
        organizationId: 'org-2',
        key: 'TKT',
        members: [lead('vera')],
      }),
    );
    return { projects, useCase: new RemoveDepartedMembersUseCase(projects) };
  };

  it('removes the departed membership from every project of the organization', async () => {
    const { projects, useCase } = await setup();

    await useCase.execute({ organizationId: 'org-1', membershipIds: ['vera'] });

    expect(
      (await projects.findByKey('org-1', 'TKT'))?.memberByMembershipId('vera'),
    ).toBeUndefined();
    expect(
      (await projects.findByKey('org-1', 'WEB'))?.memberByMembershipId('vera'),
    ).toBeUndefined();
  });

  it('removes the last Lead and keeps the other members', async () => {
    const { projects, useCase } = await setup();

    await useCase.execute({ organizationId: 'org-1', membershipIds: ['vera'] });

    const web = await projects.findByKey('org-1', 'WEB');
    expect(web?.members.map((member) => member.membershipId)).toEqual(['boris']);
  });

  it('leaves the projects of other organizations alone', async () => {
    const { projects, useCase } = await setup();

    await useCase.execute({ organizationId: 'org-1', membershipIds: ['vera'] });

    expect((await projects.findByKey('org-2', 'TKT'))?.memberByMembershipId('vera')).toBeDefined();
  });
});
