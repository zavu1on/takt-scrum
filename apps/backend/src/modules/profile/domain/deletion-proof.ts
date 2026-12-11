export enum DeletionProofKinds {
  Password = 'password',
  Email = 'email',
}

/** What a user shows to confirm the deletion of the account. The variants differ in the evidence. */
export abstract class DeletionProof {
  abstract readonly kind: DeletionProofKinds;
}

/** The password was checked outside the domain, because hashing is infrastructure. */
export class PasswordProof extends DeletionProof {
  readonly kind = DeletionProofKinds.Password;

  constructor(readonly verified: boolean) {
    super();
  }
}

/** The email typed by the user and the time when the current session was created. */
export class EmailProof extends DeletionProof {
  readonly kind = DeletionProofKinds.Email;

  constructor(
    readonly email: string,
    readonly sessionCreatedAt: Date,
  ) {
    super();
  }
}
