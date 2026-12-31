import { describe, expect, it } from 'vitest';
import {
  createExampleProjectRequestSchema,
  createProjectRequestSchema,
  exampleProjectResponseSchema,
  projectKeyFromName,
  projectKeySchema,
  projectResponseSchema,
  addProjectMemberRequestSchema,
  updateProjectMemberRequestSchema,
} from './projects.js';

describe('projectKeySchema', () => {
  it.each(['TK', 'TAKTWB'])('accepts %s', (value) => {
    expect(projectKeySchema.safeParse(value).success).toBe(true);
  });

  it.each(['T', 'TAKTWEB', 'tkt', 'TK1', 'TK-T', 'ТКТ'])('rejects %s', (value) => {
    expect(projectKeySchema.safeParse(value).success).toBe(false);
  });
});

describe('projectKeyFromName', () => {
  it.each([
    ['Takt', 'TKT'],
    ['Takt Web App', 'TWA'],
    ['Мобильное приложение', 'MP'],
    ['Ai', 'AI'],
    ['2026', 'PRJ'],
    ['А', 'PRJ'],
  ])('turns %s into %s', (name, key) => {
    expect(projectKeyFromName(name)).toBe(key);
  });
});

describe('createProjectRequestSchema', () => {
  const valid = { name: 'Takt', key: 'TKT' };

  it('accepts a request without description and sprint length', () => {
    expect(createProjectRequestSchema.safeParse(valid).success).toBe(true);
  });

  it('trims the name', () => {
    const result = createProjectRequestSchema.safeParse({ ...valid, name: '  Takt  ' });
    expect(result.data?.name).toBe('Takt');
  });

  it.each(['T', 'a'.repeat(65), '   '])('rejects name %j', (name) => {
    expect(createProjectRequestSchema.safeParse({ ...valid, name }).success).toBe(false);
  });

  it('rejects sprint length 10', () => {
    expect(createProjectRequestSchema.safeParse({ ...valid, defaultSprintDays: 10 }).success).toBe(
      false,
    );
  });

  it.each([7, 14, 21, 28])('accepts sprint length %i', (defaultSprintDays) => {
    expect(createProjectRequestSchema.safeParse({ ...valid, defaultSprintDays }).success).toBe(
      true,
    );
  });

  it('rejects a description of 2001 characters', () => {
    expect(
      createProjectRequestSchema.safeParse({ ...valid, description: 'a'.repeat(2001) }).success,
    ).toBe(false);
  });

  it('accepts a description of 2000 characters', () => {
    expect(
      createProjectRequestSchema.safeParse({ ...valid, description: 'a'.repeat(2000) }).success,
    ).toBe(true);
  });

  it('rejects an extra field', () => {
    expect(createProjectRequestSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });
});

describe('projectResponseSchema', () => {
  const permissions = [
    'view',
    'edit_issues',
    'comment',
    'move_issues',
    'rank_backlog',
    'manage_sprints',
    'check_in',
    'join_retro',
    'manage_members',
    'manage_settings',
  ];
  const valid = {
    id: '0f5b1c0e-6f0a-4d3e-9a57-0d2f6f0b9a11',
    key: 'TKT',
    name: 'Takt',
    description: null,
    defaultSprintDays: 14,
    createdAt: '2026-01-01T00:00:00.000Z',
    archivedAt: null,
    isFavorite: false,
    lastOpenedAt: null,
    myRole: 'lead',
    access: { role: 'lead', scrumRole: null, permissions },
  };

  it('accepts a lead access with no scrum role and ten permissions', () => {
    expect(projectResponseSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a response without access', () => {
    const { access: _access, ...rest } = valid;
    expect(projectResponseSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an unknown permission', () => {
    const access = { ...valid.access, permissions: [...permissions, 'delete_project'] };
    expect(projectResponseSchema.safeParse({ ...valid, access }).success).toBe(false);
  });

  it('rejects the scrum role tester', () => {
    const access = { ...valid.access, scrumRole: 'tester' };
    expect(projectResponseSchema.safeParse({ ...valid, access }).success).toBe(false);
  });
});

describe('addProjectMemberRequestSchema', () => {
  const membershipId = '0f5b1c0e-6f0a-4d3e-9a57-0d2f6f0b9a11';

  it('accepts a member with a scrum master role', () => {
    const result = addProjectMemberRequestSchema.safeParse({
      membershipId,
      role: 'member',
      scrumRole: 'scrum_master',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a viewer without a scrum role', () => {
    const result = addProjectMemberRequestSchema.safeParse({ membershipId, role: 'viewer' });
    expect(result.success).toBe(true);
  });

  it.each([
    ['role owner', { membershipId, role: 'owner' }],
    ['scrum role tester', { membershipId, role: 'member', scrumRole: 'tester' }],
    ['membershipId not a uuid', { membershipId: 'abc', role: 'member' }],
    ['an extra field', { membershipId, role: 'member', extra: 1 }],
  ])('rejects %s', (_name, body) => {
    expect(addProjectMemberRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('updateProjectMemberRequestSchema', () => {
  it('accepts a role change', () => {
    expect(updateProjectMemberRequestSchema.safeParse({ role: 'viewer' }).success).toBe(true);
  });

  it('accepts null to clear the scrum role', () => {
    const result = updateProjectMemberRequestSchema.safeParse({ scrumRole: null });
    expect(result.data).toEqual({ scrumRole: null });
  });

  it.each([
    ['an empty body', {}],
    ['role owner', { role: 'owner' }],
    ['scrum role tester', { scrumRole: 'tester' }],
    ['an extra field', { role: 'member', extra: 1 }],
  ])('rejects %s', (_name, body) => {
    expect(updateProjectMemberRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('createExampleProjectRequestSchema', () => {
  it.each(['ru', 'en'])('accepts the locale %s', (locale) => {
    expect(createExampleProjectRequestSchema.safeParse({ locale }).success).toBe(true);
  });

  it.each([
    ['locale de', { locale: 'de' }],
    ['no locale', {}],
    ['an extra field', { locale: 'ru', extra: 1 }],
  ])('rejects %s', (_name, body) => {
    expect(createExampleProjectRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('exampleProjectResponseSchema', () => {
  it('accepts a project key', () => {
    expect(exampleProjectResponseSchema.safeParse({ key: 'PRM' }).success).toBe(true);
  });

  it.each([
    ['no key', {}],
    ['a lowercase key', { key: 'prm' }],
  ])('rejects %s', (_name, body) => {
    expect(exampleProjectResponseSchema.safeParse(body).success).toBe(false);
  });
});
