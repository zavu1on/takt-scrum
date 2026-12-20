import { beforeEach, describe, expect, it } from 'vitest';
import { CreatorOrganizationRoles } from '../../domain/project-creator.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import {
  InvalidProjectKeyError,
  ProjectCreationForbiddenError,
  ProjectKeyTakenError,
} from '../../domain/projects.errors.js';
import { FakeProjectCreationSettings } from '../../testing/fake-project-creation-settings.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject } from '../../testing/project.factory.js';
import { type CreateProjectCommand, CreateProjectUseCase } from './create-project.use-case.js';

describe('CreateProjectUseCase', () => {
  let projects: InMemoryProjectRepository;
  let settings: FakeProjectCreationSettings;
  let useCase: CreateProjectUseCase;
  const now = new Date('2026-12-13T10:00:00Z');

  const command = (overrides: Partial<CreateProjectCommand> = {}): CreateProjectCommand => ({
    organizationId: 'org-1',
    membershipId: 'anna-membership',
    organizationRole: CreatorOrganizationRoles.Owner,
    key: 'TKT',
    name: 'Takt',
    description: 'Our product',
    sprintLength: 14,
    ...overrides,
  });

  beforeEach(() => {
    projects = new InMemoryProjectRepository();
    settings = new FakeProjectCreationSettings(true);
    useCase = new CreateProjectUseCase(
      projects,
      settings,
      new ImmediateUnitOfWork(),
      new FixedClock(now),
    );
  });

  it('creates a project where the creator is the only member with the Lead role', async () => {
    const project = await useCase.execute(command());

    const stored = await projects.findByKey('org-1', 'TKT');
    expect(stored?.id).toBe(project.id);
    expect(stored?.name.value).toBe('Takt');
    expect(stored?.description?.value).toBe('Our product');
    expect(stored?.sprintLength.days).toBe(14);
    expect(stored?.createdAt).toEqual(now);
    expect(stored?.members).toHaveLength(1);
    expect(stored?.members[0]).toMatchObject({
      membershipId: 'anna-membership',
      role: ProjectRoles.Lead,
    });
  });

  it('refuses a Member while the organization does not let Members create projects', async () => {
    settings.setMembersCanCreateProjects(false);

    await expect(
      useCase.execute(command({ organizationRole: CreatorOrganizationRoles.Member })),
    ).rejects.toThrow(ProjectCreationForbiddenError);
    expect(await projects.findByKey('org-1', 'TKT')).toBeNull();
  });

  it('lets a Member create a project while the flag is on', async () => {
    const project = await useCase.execute(
      command({ organizationRole: CreatorOrganizationRoles.Member }),
    );

    expect(project.members[0]?.role).toBe(ProjectRoles.Lead);
  });

  it('lets an Admin create a project while the flag is off', async () => {
    settings.setMembersCanCreateProjects(false);

    await useCase.execute(command({ organizationRole: CreatorOrganizationRoles.Admin }));

    expect(await projects.findByKey('org-1', 'TKT')).not.toBeNull();
  });

  it('rejects a key that another project of the organization uses', async () => {
    await projects.add(aProject({ organizationId: 'org-1', key: 'TKT' }));

    await expect(useCase.execute(command())).rejects.toThrow(ProjectKeyTakenError);
  });

  it('rejects a key that an archived project uses', async () => {
    await projects.add(aProject({ organizationId: 'org-1', key: 'OLD', archivedAt: now }));

    await expect(useCase.execute(command({ key: 'OLD' }))).rejects.toThrow(ProjectKeyTakenError);
  });

  it('accepts a key that only another organization uses', async () => {
    await projects.add(aProject({ organizationId: 'org-2', key: 'TKT' }));

    await useCase.execute(command());

    expect(await projects.findByKey('org-1', 'TKT')).not.toBeNull();
  });

  it('rejects a key with a broken format and stores nothing', async () => {
    await expect(useCase.execute(command({ key: 'tkt' }))).rejects.toThrow(InvalidProjectKeyError);
  });
});
