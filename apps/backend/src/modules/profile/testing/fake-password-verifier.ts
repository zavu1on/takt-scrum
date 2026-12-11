import { PasswordVerifier } from '../application/ports/password-verifier.js';

/** Fake of the password check for unit tests. Passwords are kept as plain text. */
export class FakePasswordVerifier extends PasswordVerifier {
  private readonly passwords = new Map<string, string>();

  setPassword(userId: string, password: string): void {
    this.passwords.set(userId, password);
  }

  verify(userId: string, password: string): Promise<boolean> {
    return Promise.resolve(this.passwords.get(userId) === password);
  }
}
