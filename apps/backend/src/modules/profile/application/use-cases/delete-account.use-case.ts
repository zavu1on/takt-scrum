import { Injectable } from '@nestjs/common';
import { DeletionProof, EmailProof, PasswordProof } from '../../domain/deletion-proof.js';
import { UserProfileNotFoundError } from '../../domain/profile.errors.js';
import { Clock } from '../ports/clock.js';
import { PasswordVerifier } from '../ports/password-verifier.js';
import { UserProfileRepository } from '../ports/user-profile.repository.js';

/** Exactly one of `password` and `email` is set. The request schema guarantees it. */
export interface DeleteAccountCommand {
  userId: string;
  /** When the current session was created. */
  sessionCreatedAt: Date;
  password?: string;
  email?: string;
}

/** Deletes the account of a user. The storage also ends all sessions of the user. */
@Injectable()
export class DeleteAccountUseCase {
  constructor(
    private readonly profiles: UserProfileRepository,
    private readonly passwords: PasswordVerifier,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws UserProfileNotFoundError
   * @throws DeletionPasswordInvalidError
   * @throws DeletionEmailMismatchError
   * @throws DeletionReauthRequiredError
   */
  async execute(command: DeleteAccountCommand): Promise<void> {
    const profile = await this.profiles.findById(command.userId);
    if (profile === null) {
      throw new UserProfileNotFoundError(`No profile for ${command.userId}`);
    }

    const proof = await this.toProof(command);
    await this.profiles.save(profile.delete(proof, this.clock.now()));
  }

  private async toProof(command: DeleteAccountCommand): Promise<DeletionProof> {
    if (command.password !== undefined) {
      return new PasswordProof(await this.passwords.verify(command.userId, command.password));
    }
    return new EmailProof(command.email ?? '', command.sessionCreatedAt);
  }
}
