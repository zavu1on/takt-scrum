import { describe, expect, it } from 'vitest';
import {
  ASSIGNABLE_ROLES,
  ORGANIZATION_ERROR_CODES,
  ORGANIZATION_ROLES,
  ORG_LOGO_MAX_BYTES,
  ORG_LOGO_MIME_TYPES,
  SLUG_MAX,
  changeMemberRoleRequestSchema,
  createOrganizationRequestSchema,
  memberResponseSchema,
  membersResponseSchema,
  transferOwnershipRequestSchema,
  slugSchema,
  slugify,
  updateOrganizationRequestSchema,
  workingDaysSchema,
} from './organizations.js';

describe('slugSchema', () => {
  it('accepts a valid slug', () => {
    expect(slugSchema.safeParse('acme-2').success).toBe(true);
  });

  it.each(['Acme', 'ac', '-acme', 'acme-', 'ac--me', 'acme_team', 'a'.repeat(41)])(
    'rejects %s',
    (value) => {
      expect(slugSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('slugify', () => {
  it('builds a slug from a latin name', () => {
    expect(slugify('Acme Corp.')).toBe('acme-corp');
  });

  it('transliterates cyrillic', () => {
    expect(slugify('Ромашка и Ко')).toBe('romashka-i-ko');
  });

  it('falls back to org when nothing is left', () => {
    expect(slugify('!!')).toBe('org');
  });

  it('pads a too short result to org', () => {
    expect(slugify('Ab')).toBe('org');
  });

  it('truncates to the limit without a trailing hyphen', () => {
    const result = slugify(`${'a'.repeat(39)} bbb`);
    expect(result).toBe('a'.repeat(39));
    expect(result.length).toBeLessThanOrEqual(SLUG_MAX);
  });
});

describe('createOrganizationRequestSchema', () => {
  it('trims the name', () => {
    const parsed = createOrganizationRequestSchema.safeParse({ name: '  Acme  ', slug: 'acme' });
    expect(parsed.success && parsed.data).toEqual({ name: 'Acme', slug: 'acme' });
  });

  it.each(['A', 'a'.repeat(65), '   '])('rejects the name %j', (name) => {
    expect(createOrganizationRequestSchema.safeParse({ name, slug: 'acme' }).success).toBe(false);
  });

  it('rejects an invalid slug', () => {
    expect(createOrganizationRequestSchema.safeParse({ name: 'Acme', slug: 'Acme' }).success).toBe(
      false,
    );
  });

  it('rejects unknown fields', () => {
    expect(
      createOrganizationRequestSchema.safeParse({ name: 'Acme', slug: 'acme', role: 'owner' })
        .success,
    ).toBe(false);
  });
});

describe('workingDaysSchema', () => {
  it('accepts unique ISO weekdays', () => {
    expect(workingDaysSchema.safeParse([1, 2, 3, 4, 5]).success).toBe(true);
  });

  it.each([[[]], [[1, 1]], [[0]], [[8]], [[1.5]]])('rejects %j', (value) => {
    expect(workingDaysSchema.safeParse(value).success).toBe(false);
  });
});

describe('updateOrganizationRequestSchema', () => {
  it('accepts a partial change', () => {
    expect(
      updateOrganizationRequestSchema.safeParse({ membersCanCreateProjects: false }).success,
    ).toBe(true);
  });

  it('rejects an empty request', () => {
    expect(updateOrganizationRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an unknown time zone', () => {
    expect(updateOrganizationRequestSchema.safeParse({ timezone: 'Mars/Olympus' }).success).toBe(
      false,
    );
  });

  it('rejects empty working days', () => {
    expect(updateOrganizationRequestSchema.safeParse({ workingDays: [] }).success).toBe(false);
  });
});

describe('constants', () => {
  it('lists roles and limits', () => {
    expect(ORGANIZATION_ROLES).toEqual(['owner', 'admin', 'member']);
    expect(ASSIGNABLE_ROLES).toEqual(['admin', 'member']);
    expect(ORG_LOGO_MAX_BYTES).toBe(5242880);
    expect(ORG_LOGO_MIME_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(ORGANIZATION_ERROR_CODES).toContain('INVALID_SLUG');
  });
});

describe('changeMemberRoleRequestSchema', () => {
  it.each(['admin', 'member'])('accepts %s', (role) => {
    expect(changeMemberRoleRequestSchema.safeParse({ role }).success).toBe(true);
  });

  it('rejects owner', () => {
    expect(changeMemberRoleRequestSchema.safeParse({ role: 'owner' }).success).toBe(false);
  });
});

describe('transferOwnershipRequestSchema', () => {
  it('accepts a UUID', () => {
    expect(
      transferOwnershipRequestSchema.safeParse({
        membershipId: '3f2b8c1e-5a4d-4e6f-8b7a-9c0d1e2f3a4b',
      }).success,
    ).toBe(true);
  });

  it('rejects a non-UUID', () => {
    expect(transferOwnershipRequestSchema.safeParse({ membershipId: 'abc' }).success).toBe(false);
  });
});

describe('membersResponseSchema', () => {
  it('accepts a list of members', () => {
    const member = {
      membershipId: '3f2b8c1e-5a4d-4e6f-8b7a-9c0d1e2f3a4b',
      userId: '4a2b8c1e-5a4d-4e6f-8b7a-9c0d1e2f3a4b',
      name: 'Anna',
      email: 'anna@example.com',
      avatarUrl: null,
      role: 'owner',
      joinedAt: '2026-01-01T00:00:00.000Z',
    };
    expect(memberResponseSchema.safeParse(member).success).toBe(true);
    expect(membersResponseSchema.safeParse([member]).success).toBe(true);
    expect(membersResponseSchema.safeParse([{ ...member, role: 'boss' }]).success).toBe(false);
  });
});
