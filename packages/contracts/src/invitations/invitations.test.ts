import { describe, expect, it } from 'vitest';
import {
  INVITATION_ERROR_CODES,
  INVITATION_STATUSES,
  INVITATION_TTL_DAYS,
  INVITE_MAX_EMAILS,
  alreadyInvitedDetailsSchema,
  incomingInvitationResponseSchema,
  incomingInvitationsResponseSchema,
  invitationLinkResponseSchema,
  invitationPreviewResponseSchema,
  invitationTokenQuerySchema,
  inviteMembersRequestSchema,
  parseInviteeEmails,
  sentInvitationResponseSchema,
  sentInvitationsResponseSchema,
} from './invitations.js';

describe('inviteMembersRequestSchema', () => {
  it('accepts emails with an assignable role and normalizes them', () => {
    const parsed = inviteMembersRequestSchema.safeParse({
      emails: ['  Boris@Example.com '],
      role: 'member',
    });
    expect(parsed.success && parsed.data).toEqual({
      emails: ['boris@example.com'],
      role: 'member',
    });
  });

  it('rejects an empty list', () => {
    expect(inviteMembersRequestSchema.safeParse({ emails: [], role: 'member' }).success).toBe(
      false,
    );
  });

  it('accepts 20 addresses and rejects 21', () => {
    const make = (n: number) => Array.from({ length: n }, (_, i) => `user${i}@example.com`);
    expect(inviteMembersRequestSchema.safeParse({ emails: make(20), role: 'admin' }).success).toBe(
      true,
    );
    expect(inviteMembersRequestSchema.safeParse({ emails: make(21), role: 'admin' }).success).toBe(
      false,
    );
  });

  it('rejects an invalid email', () => {
    expect(inviteMembersRequestSchema.safeParse({ emails: ['nope'], role: 'member' }).success).toBe(
      false,
    );
  });

  it('rejects the owner role and unknown fields', () => {
    expect(
      inviteMembersRequestSchema.safeParse({ emails: ['a@example.com'], role: 'owner' }).success,
    ).toBe(false);
    expect(
      inviteMembersRequestSchema.safeParse({ emails: ['a@example.com'], role: 'member', x: 1 })
        .success,
    ).toBe(false);
  });

  it('exposes the limits', () => {
    expect(INVITE_MAX_EMAILS).toBe(20);
    expect(INVITATION_TTL_DAYS).toBe(7);
  });
});

describe('parseInviteeEmails', () => {
  it('splits by commas and new lines and trims spaces', () => {
    expect(parseInviteeEmails(' a@x.com, b@x.com\nc@x.com \r\n d@x.com ')).toEqual([
      'a@x.com',
      'b@x.com',
      'c@x.com',
      'd@x.com',
    ]);
  });

  it('drops empty parts', () => {
    expect(parseInviteeEmails(',\n a@x.com ,, \n')).toEqual(['a@x.com']);
    expect(parseInviteeEmails('')).toEqual([]);
  });
});

describe('invitationTokenQuerySchema', () => {
  it('accepts a token', () => {
    expect(invitationTokenQuerySchema.safeParse({ token: 'abc' }).success).toBe(true);
  });

  it('rejects a missing, empty or too long token', () => {
    expect(invitationTokenQuerySchema.safeParse({}).success).toBe(false);
    expect(invitationTokenQuerySchema.safeParse({ token: '' }).success).toBe(false);
    expect(invitationTokenQuerySchema.safeParse({ token: 'a'.repeat(129) }).success).toBe(false);
  });
});

const id = '2b1c4c1e-8f3a-4d55-9a59-7a3a6f1d2e10';

describe('invitation responses', () => {
  const sent = {
    id,
    email: 'boris@example.com',
    role: 'member',
    status: 'pending',
    invitedByName: 'Anna',
    sentAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2026-01-08T00:00:00.000Z',
  };

  it('parses a sent invitation and a list', () => {
    expect(sentInvitationResponseSchema.safeParse(sent).success).toBe(true);
    expect(sentInvitationsResponseSchema.safeParse([sent]).success).toBe(true);
    expect(sentInvitationResponseSchema.safeParse({ ...sent, status: 'unknown' }).success).toBe(
      false,
    );
    expect(INVITATION_STATUSES).toEqual(['pending', 'accepted', 'declined', 'revoked', 'expired']);
  });

  it('parses a link', () => {
    expect(
      invitationLinkResponseSchema.safeParse({ url: 'https://x/signup?invite=t' }).success,
    ).toBe(true);
    expect(invitationLinkResponseSchema.safeParse({}).success).toBe(false);
  });

  it('parses an incoming invitation', () => {
    const incoming = {
      id,
      organization: { name: 'Acme', slug: 'acme', logoUrl: null },
      role: 'admin',
      invitedByName: 'Anna',
      expiresAt: '2026-01-08T00:00:00.000Z',
    };
    expect(incomingInvitationResponseSchema.safeParse(incoming).success).toBe(true);
    expect(
      incomingInvitationResponseSchema.safeParse({ ...incoming, organization: { name: 'Acme' } })
        .success,
    ).toBe(false);
  });

  it('parses a list of incoming invitations', () => {
    const incoming = {
      id,
      organization: { name: 'Acme', slug: 'acme', logoUrl: null },
      role: 'admin',
      invitedByName: 'Anna',
      expiresAt: '2026-01-08T00:00:00.000Z',
    };
    expect(incomingInvitationsResponseSchema.safeParse([]).success).toBe(true);
    expect(incomingInvitationsResponseSchema.safeParse([incoming]).success).toBe(true);
    expect(incomingInvitationsResponseSchema.safeParse(incoming).success).toBe(false);
  });

  it('parses a preview', () => {
    const preview = {
      organizationName: 'Acme',
      invitedByName: 'Anna',
      email: 'boris@example.com',
      role: 'member',
      status: 'pending',
      expiresAt: '2026-01-08T00:00:00.000Z',
      accountExists: false,
    };
    expect(invitationPreviewResponseSchema.safeParse(preview).success).toBe(true);
    expect(
      invitationPreviewResponseSchema.safeParse({ ...preview, accountExists: 'no' }).success,
    ).toBe(false);
  });
});

describe('invitation errors', () => {
  it('lists the error codes', () => {
    expect(INVITATION_ERROR_CODES).toEqual([
      'EMAIL_NOT_VERIFIED',
      'ALREADY_MEMBER',
      'ALREADY_INVITED',
      'INVITATION_NOT_FOUND',
      'INVITATION_EXPIRED',
      'INVITATION_NOT_PENDING',
      'INVITATION_EMAIL_MISMATCH',
    ]);
  });

  it('parses already-invited details', () => {
    expect(alreadyInvitedDetailsSchema.safeParse({ emails: ['a@example.com'] }).success).toBe(true);
    expect(alreadyInvitedDetailsSchema.safeParse({ emails: ['bad'] }).success).toBe(false);
  });
});
