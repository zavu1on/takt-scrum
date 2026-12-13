export enum AvatarKinds {
  Stored = 'stored',
  External = 'external',
}

/** Picture of a user. The variants differ in where the file lives. */
export abstract class Avatar {
  abstract readonly kind: AvatarKinds;
  abstract get url(): string;
}

export const STORED_AVATAR_URL_PREFIX = '/api/avatars/';

/** A file in our own storage, served by the backend. */
export class StoredAvatar extends Avatar {
  readonly kind = AvatarKinds.Stored;

  constructor(readonly avatarId: string) {
    super();
  }

  get url(): string {
    return `${STORED_AVATAR_URL_PREFIX}${this.avatarId}`;
  }
}

/** An address on another site, for example the GitHub picture. */
export class ExternalAvatar extends Avatar {
  readonly kind = AvatarKinds.External;

  constructor(readonly url: string) {
    super();
  }
}
