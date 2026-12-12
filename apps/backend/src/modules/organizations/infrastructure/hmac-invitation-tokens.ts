import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  type IssuedInvitationToken,
  InvitationTokens,
} from '../application/ports/invitation-tokens.js';

const KEY_PURPOSE = 'takt:invitation-token:v1';
const NONCE_BYTES = 16;

/**
 * Invitation tokens as `base64url(HMAC-SHA256(key, invitationId + "." + nonce))`.
 * The key comes from the application secret, so a leaked database does not reveal live links.
 */
export class HmacInvitationTokens extends InvitationTokens {
  private readonly key: Buffer;

  constructor(secret: string) {
    super();
    this.key = createHmac('sha256', secret).update(KEY_PURPOSE).digest();
  }

  issue(invitationId: string): IssuedInvitationToken {
    const nonce = randomBytes(NONCE_BYTES).toString('base64url');
    const token = this.tokenFor(invitationId, nonce);
    return { token, nonce, hash: this.hash(token) };
  }

  tokenFor(invitationId: string, nonce: string): string {
    return createHmac('sha256', this.key).update(`${invitationId}.${nonce}`).digest('base64url');
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
