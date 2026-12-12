import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  AVATAR_SIZE_PX,
  PROFILE_ERROR_CODES,
  deleteAccountRequestSchema,
  deletionSoleOwnerDetailsSchema,
  profileErrorCodeSchema,
  updateProfileRequestSchema,
} from './profile.js';

describe('updateProfileRequestSchema', () => {
  it('accepts a partial change', () => {
    expect(updateProfileRequestSchema.safeParse({ theme: 'dark' }).success).toBe(true);
    const parsed = updateProfileRequestSchema.safeParse({ name: '  Anna  ', locale: 'en' });
    expect(parsed.success && parsed.data).toEqual({ name: 'Anna', locale: 'en' });
  });

  it('rejects an empty object', () => {
    expect(updateProfileRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects email and avatarUrl', () => {
    expect(updateProfileRequestSchema.safeParse({ name: 'Anna', email: 'a@b.co' }).success).toBe(
      false,
    );
    expect(updateProfileRequestSchema.safeParse({ avatarUrl: 'http://x' }).success).toBe(false);
  });

  it('rejects invalid values', () => {
    for (const body of [
      { name: '' },
      { name: '   ' },
      { name: 'a'.repeat(65) },
      { timezone: 'Mars/Olympus' },
      { locale: 'de' },
      { theme: 'blue' },
    ]) {
      expect(updateProfileRequestSchema.safeParse(body).success).toBe(false);
    }
    expect(updateProfileRequestSchema.safeParse({ name: 'a'.repeat(64) }).success).toBe(true);
  });
});

describe('deleteAccountRequestSchema', () => {
  it('accepts exactly one of password and email', () => {
    expect(deleteAccountRequestSchema.safeParse({ password: 'secret' }).success).toBe(true);
    const parsed = deleteAccountRequestSchema.safeParse({ email: 'Anna@Example.com' });
    expect(parsed.success && parsed.data).toEqual({ email: 'anna@example.com' });
  });

  it('rejects an empty object, both fields, extra fields and an empty password', () => {
    expect(deleteAccountRequestSchema.safeParse({}).success).toBe(false);
    expect(
      deleteAccountRequestSchema.safeParse({ password: 'secret', email: 'a@b.co' }).success,
    ).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ password: 'x', name: 'y' }).success).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ password: '' }).success).toBe(false);
  });
});

describe('profile constants', () => {
  it('has the expected error codes and avatar limits', () => {
    expect(profileErrorCodeSchema.safeParse('AVATAR_TOO_LARGE').success).toBe(true);
    expect(profileErrorCodeSchema.safeParse('NOPE').success).toBe(false);
    expect(PROFILE_ERROR_CODES).toHaveLength(6);
    expect(AVATAR_MAX_BYTES).toBe(5242880);
    expect(AVATAR_MIME_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(AVATAR_SIZE_PX).toBe(256);
  });
});

describe('deletion sole owner', () => {
  it('has its own error code', () => {
    expect(profileErrorCodeSchema.safeParse('DELETION_SOLE_OWNER').success).toBe(true);
  });

  it('parses the list of blocking organizations', () => {
    const parsed = deletionSoleOwnerDetailsSchema.safeParse({
      organizations: [{ name: 'Acme', slug: 'acme' }],
    });
    expect(parsed.success && parsed.data).toEqual({
      organizations: [{ name: 'Acme', slug: 'acme' }],
    });
    expect(
      deletionSoleOwnerDetailsSchema.safeParse({ organizations: [{ name: 'Acme' }] }).success,
    ).toBe(false);
    expect(deletionSoleOwnerDetailsSchema.safeParse({}).success).toBe(false);
  });
});
