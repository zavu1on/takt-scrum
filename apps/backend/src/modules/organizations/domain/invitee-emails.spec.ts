import { describe, expect, it } from 'vitest';
import { InviteeEmails } from './invitee-emails.js';
import { InvalidInviteeEmailsError } from './organizations.errors.js';

const emails = (count: number) => Array.from({ length: count }, (_, i) => `user${i}@example.com`);

describe('InviteeEmails', () => {
  it('lowercases the addresses', () => {
    expect(InviteeEmails.create(['Vera@Example.com']).values).toEqual(['vera@example.com']);
  });

  it('collapses repeated addresses and keeps the first position', () => {
    const invitees = InviteeEmails.create([
      'vera@example.com',
      'gleb@example.com',
      'VERA@example.com',
    ]);

    expect(invitees.values).toEqual(['vera@example.com', 'gleb@example.com']);
  });

  it('accepts 20 addresses', () => {
    expect(InviteeEmails.create(emails(20)).values).toHaveLength(20);
  });

  it('rejects 21 different addresses', () => {
    expect(() => InviteeEmails.create(emails(21))).toThrow(InvalidInviteeEmailsError);
  });

  it('counts the addresses after duplicates are collapsed', () => {
    expect(InviteeEmails.create([...emails(20), 'USER0@example.com']).values).toHaveLength(20);
  });

  it('rejects an empty list', () => {
    expect(() => InviteeEmails.create([])).toThrow(InvalidInviteeEmailsError);
  });
});
