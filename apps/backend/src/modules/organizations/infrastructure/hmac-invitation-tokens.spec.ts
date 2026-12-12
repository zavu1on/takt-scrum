import { describe, expect, it } from 'vitest';
import { HmacInvitationTokens } from './hmac-invitation-tokens.js';

const SECRET = 's'.repeat(32);
const ID = '0190a5f0-0000-7000-8000-000000000001';

describe('HmacInvitationTokens', () => {
  const tokens = new HmacInvitationTokens(SECRET);

  it('computes the issued token again from the invitation id and the nonce', () => {
    const issued = tokens.issue(ID);

    expect(tokens.tokenFor(ID, issued.nonce)).toBe(issued.token);
  });

  it('gives another token for a new nonce', () => {
    const first = tokens.issue(ID);
    const second = tokens.issue(ID);

    expect(second.nonce).not.toBe(first.nonce);
    expect(second.token).not.toBe(first.token);
  });

  it('gives another token for another invitation', () => {
    const { nonce } = tokens.issue(ID);

    expect(tokens.tokenFor('0190a5f0-0000-7000-8000-000000000002', nonce)).not.toBe(
      tokens.tokenFor(ID, nonce),
    );
  });

  it('gives another token under another secret', () => {
    const { nonce, token } = tokens.issue(ID);

    expect(new HmacInvitationTokens('t'.repeat(32)).tokenFor(ID, nonce)).not.toBe(token);
  });

  it('makes a URL-safe token', () => {
    expect(tokens.issue(ID).token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('stores a hash that differs from the token and is the same for the same token', () => {
    const issued = tokens.issue(ID);

    expect(issued.hash).not.toBe(issued.token);
    expect(tokens.hash(issued.token)).toBe(issued.hash);
  });
});
