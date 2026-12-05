import { describe, expect, it } from 'vitest';
import {
  AUTH_ERROR_CODES,
  authErrorCodeSchema,
  currentUserResponseSchema,
  signInRequestSchema,
  signUpRequestSchema,
  userAdditionalFields,
} from './auth.js';

const valid = {
  name: 'Anna',
  email: 'anna@example.com',
  password: 'password1',
  timezone: 'Europe/Moscow',
};

describe('signUpRequestSchema', () => {
  it('lower-cases and trims the email', () => {
    const result = signUpRequestSchema.safeParse({ ...valid, email: '  Anna.Smith@Example.COM ' });
    expect(result.success && result.data.email).toBe('anna.smith@example.com');
  });
});

describe('signUpRequestSchema constraints', () => {
  it('accepts a valid request, including the UTC time zone', () => {
    expect(signUpRequestSchema.safeParse(valid).success).toBe(true);
    expect(signUpRequestSchema.safeParse({ ...valid, timezone: 'UTC' }).success).toBe(true);
  });

  it.each(['1234567', 'x'.repeat(129)])('rejects a password of length %#', (password) => {
    expect(signUpRequestSchema.safeParse({ ...valid, password }).success).toBe(false);
  });

  it('accepts passwords of 8 and 128 characters', () => {
    expect(signUpRequestSchema.safeParse({ ...valid, password: 'x'.repeat(8) }).success).toBe(true);
    expect(signUpRequestSchema.safeParse({ ...valid, password: 'x'.repeat(128) }).success).toBe(
      true,
    );
  });

  it.each(['   ', '', 'a'.repeat(65)])('rejects the name %#', (name) => {
    expect(signUpRequestSchema.safeParse({ ...valid, name }).success).toBe(false);
  });

  it('trims the name', () => {
    const result = signUpRequestSchema.safeParse({ ...valid, name: '  Anna ' });
    expect(result.success && result.data.name).toBe('Anna');
  });

  it.each(['anna@', 'not-an-email', `${'a'.repeat(250)}@example.com`])(
    'rejects the email %#',
    (email) => {
      expect(signUpRequestSchema.safeParse({ ...valid, email }).success).toBe(false);
    },
  );

  it('rejects an unknown time zone', () => {
    expect(signUpRequestSchema.safeParse({ ...valid, timezone: 'Mars/Olympus' }).success).toBe(
      false,
    );
  });
});

describe('signInRequestSchema', () => {
  it('normalizes the email and keeps rememberMe', () => {
    const result = signInRequestSchema.safeParse({
      email: ' Anna@Example.com',
      password: 'whatever',
      rememberMe: true,
    });
    expect(result.success && result.data).toEqual({
      email: 'anna@example.com',
      password: 'whatever',
      rememberMe: true,
    });
  });

  it('rejects a non-boolean rememberMe', () => {
    expect(
      signInRequestSchema.safeParse({ email: 'a@b.co', password: 'x', rememberMe: 'yes' }).success,
    ).toBe(false);
  });
});

describe('currentUserResponseSchema', () => {
  const user = {
    id: '3f1c2b8e-5a0d-4c53-9d6e-2f4b7a1c9e10',
    email: 'anna@example.com',
    name: 'Анна',
    emailVerified: false,
    avatarUrl: null,
    timezone: 'Europe/Moscow',
    locale: 'ru',
    theme: 'system',
  };

  it('parses the profile of the current user', () => {
    expect(currentUserResponseSchema.safeParse(user).data).toEqual(user);
  });

  it('drops service fields from the parsed result', () => {
    const result = currentUserResponseSchema.safeParse({
      ...user,
      password: 'hash',
      token: 'session-token',
      deletedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(result.data).toEqual(user);
  });

  it('rejects an id that is not a UUID', () => {
    expect(currentUserResponseSchema.safeParse({ ...user, id: '123' }).success).toBe(false);
  });

  it('rejects unknown locale and theme', () => {
    expect(currentUserResponseSchema.safeParse({ ...user, locale: 'de' }).success).toBe(false);
    expect(currentUserResponseSchema.safeParse({ ...user, theme: 'blue' }).success).toBe(false);
  });
});

describe('authErrorCodeSchema', () => {
  it('accepts every known code and rejects others', () => {
    expect(AUTH_ERROR_CODES).toEqual([
      'INVALID_EMAIL_OR_PASSWORD',
      'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
      'TOO_MANY_ATTEMPTS',
      'PASSWORD_TOO_SHORT',
      'PASSWORD_TOO_LONG',
      'INVALID_EMAIL',
      'INVALID_NAME',
    ]);
    expect(authErrorCodeSchema.safeParse('TOO_MANY_ATTEMPTS').success).toBe(true);
    expect(authErrorCodeSchema.safeParse('INVALID_NAME').success).toBe(true);
    expect(authErrorCodeSchema.safeParse('SOMETHING_ELSE').success).toBe(false);
  });
});

describe('userAdditionalFields', () => {
  it('describes only fields that exist in currentUserResponseSchema', () => {
    for (const key of Object.keys(userAdditionalFields)) {
      expect(Object.keys(currentUserResponseSchema.shape)).toContain(key);
    }
    expect(Object.keys(userAdditionalFields).toSorted()).toEqual(['locale', 'theme', 'timezone']);
  });
});
