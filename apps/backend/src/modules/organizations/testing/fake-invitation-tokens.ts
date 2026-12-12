import {
  type IssuedInvitationToken,
  InvitationTokens,
} from '../application/ports/invitation-tokens.js';

/** Fake tokens: readable and predictable (`token-1`, `token-2`, ...). The hash adds a prefix. */
export class FakeInvitationTokens extends InvitationTokens {
  private counter = 0;

  issue(invitationId: string): IssuedInvitationToken {
    const nonce = `nonce-${++this.counter}`;
    const token = this.tokenFor(invitationId, nonce);
    return { token, nonce, hash: this.hash(token) };
  }

  tokenFor(invitationId: string, nonce: string): string {
    return `token-${invitationId}-${nonce}`;
  }

  hash(token: string): string {
    return `hash:${token}`;
  }
}
