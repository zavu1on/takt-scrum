/** Checks a password against the stored hash of a user. */
export abstract class PasswordVerifier {
  /** @returns `false` for a wrong password and for a user who has no password */
  abstract verify(userId: string, password: string): Promise<boolean>;
}
