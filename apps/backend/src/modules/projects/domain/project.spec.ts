import { describe, expect, it } from 'vitest';
import { aProject } from '../testing/project.factory.js';
import { CreatorOrganizationRoles, ProjectCreator } from './project-creator.js';
import { ProjectRoles } from './project-roles.js';
import { ProjectCreationForbiddenError } from './projects.errors.js';
import { Project } from './project.js';

const NOW = new Date('2026-12-01T09:00:00Z');

const input = {
  organizationId: 'org-1',
  memberId: 'member-1',
  key: 'TKT',
  name: '  Takt  ',
  description: '',
  sprintLength: undefined,
};

describe('Project', () => {
  it('makes the creator the only member with the Lead role', () => {
    const creator = ProjectCreator.of('membership-1', CreatorOrganizationRoles.Member, true);
    const project = Project.create(input, creator, 'project-1', NOW);
    expect(project.members.map((m) => [m.membershipId, m.role])).toEqual([
      ['membership-1', ProjectRoles.Lead],
    ]);
  });

  it('normalizes the fields and applies defaults', () => {
    const creator = ProjectCreator.of('membership-1', CreatorOrganizationRoles.Owner, false);
    const project = Project.create(input, creator, 'project-1', NOW);
    expect(project.name.value).toBe('Takt');
    expect(project.description).toBeNull();
    expect(project.sprintLength.days).toBe(14);
    expect(project.key.value).toBe('TKT');
    expect(project.createdAt).toBe(NOW);
    expect(project.archivedAt).toBeNull();
  });

  it('restores a stored project without checks', () => {
    const project = aProject({ key: 'ABC', archivedAt: NOW });
    expect(project.key.value).toBe('ABC');
    expect(project.archivedAt).toBe(NOW);
  });
});

describe('ProjectCreator', () => {
  it('lets a Member create projects when the organization allows it', () => {
    expect(() => ProjectCreator.of('m', CreatorOrganizationRoles.Member, true)).not.toThrow();
  });

  it('forbids a Member to create projects when the organization does not allow it', () => {
    expect(() => ProjectCreator.of('m', CreatorOrganizationRoles.Member, false)).toThrow(
      ProjectCreationForbiddenError,
    );
  });

  it.each([CreatorOrganizationRoles.Owner, CreatorOrganizationRoles.Admin])(
    'lets %s create projects when the flag is off',
    (role) => {
      expect(() => ProjectCreator.of('m', role, false)).not.toThrow();
    },
  );
});
