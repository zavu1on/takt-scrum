/** A freshly issued invitation token. The `token` goes to the link only: the store keeps `hash` and `nonce`. */
export interface IssuedInvitationToken {
  token: string;
  hash: string;
  nonce: string;
}

/** Makes the secret tokens of invitation links. The token is computed again from the nonce, never stored. */
export abstract class InvitationTokens {
  /** Issues a token with a new random nonce. */
  abstract issue(invitationId: string): IssuedInvitationToken;

  /** @returns the token that `issue` made for the invitation and the nonce */
  abstract tokenFor(invitationId: string, nonce: string): string;

  /** @returns the value to store and to look the invitation up by */
  abstract hash(token: string): string;
}
