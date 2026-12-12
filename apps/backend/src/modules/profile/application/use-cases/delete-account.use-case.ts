import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { DeletionProof, EmailProof, PasswordProof } from '../../domain/deletion-proof.js';
import { DeletionSoleOwnerError, UserProfileNotFoundError } from '../../domain/profile.errors.js';
import { Clock } from '../ports/clock.js';
import { OrganizationMemberships } from '../ports/organization-memberships.js';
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

/**
 * Deletes the account of a user. The proof is checked first, then the organizations of the user.
 * The storage also ends all sessions of the user. The departure from organizations and the
 * deletion are one atomic step.
 */
@Injectable()
export class DeleteAccountUseCase {
  constructor(
    private readonly profiles: UserProfileRepository,
    private readonly passwords: PasswordVerifier,
    private readonly memberships: OrganizationMemberships,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws UserProfileNotFoundError
   * @throws DeletionPasswordInvalidError
   * @throws DeletionEmailMismatchError
   * @throws DeletionReauthRequiredError
   * @throws DeletionSoleOwnerError when the user is the Owner of an organization with other members
   */
  async execute(command: DeleteAccountCommand): Promise<void> {
    const profile = await this.profiles.findById(command.userId);
    if (profile === null) {
      throw new UserProfileNotFoundError(`No profile for ${command.userId}`);
    }

    const proof = await this.toProof(command);
    const now = this.clock.now();
    const deleted = profile.delete(proof, now);

    const blocking = await this.memberships.findBlockingOwnerships(command.userId);
    if (blocking.length > 0) throw new DeletionSoleOwnerError(blocking);

    await this.unitOfWork.run(async () => {
      await this.memberships.departAll(command.userId, now);
      await this.profiles.save(deleted);
    });
  }

  private async toProof(command: DeleteAccountCommand): Promise<DeletionProof> {
    if (command.password !== undefined) {
      return new PasswordProof(await this.passwords.verify(command.userId, command.password));
    }
    return new EmailProof(command.email ?? '', command.sessionCreatedAt);
  }
}
