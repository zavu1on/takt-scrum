import { beforeEach, describe, expect, it } from 'vitest';
import { Locales, Themes } from '../../domain/preferences.js';
import {
  DeletionEmailMismatchError,
  DeletionPasswordInvalidError,
  DeletionSoleOwnerError,
  UserProfileNotFoundError,
} from '../../domain/profile.errors.js';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { InMemoryOrganizationMemberships } from '../../testing/in-memory-organization-memberships.js';
import { UserProfile } from '../../domain/user-profile.js';
import { FakePasswordVerifier } from '../../testing/fake-password-verifier.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryUserProfileRepository } from '../../testing/in-memory-user-profile.repository.js';
import { DeleteAccountUseCase } from './delete-account.use-case.js';

const ANNA_ID = '0190a000-0000-7000-8000-000000000001';
const NOW = new Date('2026-05-01T12:00:00Z');

function aProfile(hasPassword: boolean) {
  return UserProfile.restore({
    id: ANNA_ID,
    email: 'anna@example.com',
    name: 'Анна',
    timezone: 'Europe/Moscow',
    locale: Locales.Ru,
    theme: Themes.System,
    avatar: null,
    hasPassword,
    deletedAt: null,
  });
}

describe('DeleteAccountUseCase', () => {
  let repository: InMemoryUserProfileRepository;
  let verifier: FakePasswordVerifier;
  let memberships: InMemoryOrganizationMemberships;
  let useCase: DeleteAccountUseCase;

  beforeEach(() => {
    repository = new InMemoryUserProfileRepository();
    verifier = new FakePasswordVerifier();
    memberships = new InMemoryOrganizationMemberships();
    useCase = new DeleteAccountUseCase(
      repository,
      verifier,
      memberships,
      new ImmediateUnitOfWork(),
      new FixedClock(NOW),
    );
  });

  it('marks the account of a user with a password deleted when the password is right', async () => {
    await repository.save(aProfile(true));
    verifier.setPassword(ANNA_ID, 'correct-horse-1');

    await useCase.execute({
      userId: ANNA_ID,
      sessionCreatedAt: NOW,
      password: 'correct-horse-1',
    });

    expect(repository.stored(ANNA_ID)?.deletedAt).toEqual(NOW);
  });

  it('keeps the account when the password is wrong', async () => {
    await repository.save(aProfile(true));
    verifier.setPassword(ANNA_ID, 'correct-horse-1');

    await expect(
      useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, password: 'wrong' }),
    ).rejects.toThrow(DeletionPasswordInvalidError);
    expect(repository.stored(ANNA_ID)?.deletedAt).toBeNull();
  });

  it('keeps the account of a user with a password when only an email is given', async () => {
    await repository.save(aProfile(true));

    await expect(
      useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, email: 'anna@example.com' }),
    ).rejects.toThrow(DeletionPasswordInvalidError);
    expect(repository.stored(ANNA_ID)?.deletedAt).toBeNull();
  });

  it('marks the account of a user without a password deleted when the email is right', async () => {
    await repository.save(aProfile(false));

    await useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, email: 'ANNA@example.com' });

    expect(repository.stored(ANNA_ID)?.deletedAt).toEqual(NOW);
  });

  it('keeps the account of a user without a password when the email is another', async () => {
    await repository.save(aProfile(false));

    await expect(
      useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, email: 'boris@example.com' }),
    ).rejects.toThrow(DeletionEmailMismatchError);
    expect(repository.stored(ANNA_ID)?.deletedAt).toBeNull();
  });

  it('fails for a user without a profile', async () => {
    await expect(
      useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, password: 'x' }),
    ).rejects.toThrow(UserProfileNotFoundError);
  });

  it('takes the user out of their organizations when the account is deleted', async () => {
    await repository.save(aProfile(true));
    verifier.setPassword(ANNA_ID, 'correct-horse-1');

    await useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, password: 'correct-horse-1' });

    expect(memberships.departed).toEqual([ANNA_ID]);
  });

  it('keeps the account and the memberships while the user is the Owner among other members', async () => {
    await repository.save(aProfile(true));
    verifier.setPassword(ANNA_ID, 'correct-horse-1');
    memberships.setBlocking(ANNA_ID, [{ name: 'Acme', slug: 'acme' }]);

    const failure = await useCase
      .execute({ userId: ANNA_ID, sessionCreatedAt: NOW, password: 'correct-horse-1' })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DeletionSoleOwnerError);
    expect((failure as DeletionSoleOwnerError).organizations).toEqual([
      { name: 'Acme', slug: 'acme' },
    ]);
    expect(repository.stored(ANNA_ID)?.deletedAt).toBeNull();
    expect(memberships.departed).toEqual([]);
  });

  it('reports a wrong password before the organizations that block the deletion', async () => {
    await repository.save(aProfile(true));
    verifier.setPassword(ANNA_ID, 'correct-horse-1');
    memberships.setBlocking(ANNA_ID, [{ name: 'Acme', slug: 'acme' }]);

    await expect(
      useCase.execute({ userId: ANNA_ID, sessionCreatedAt: NOW, password: 'wrong' }),
    ).rejects.toThrow(DeletionPasswordInvalidError);
  });
});
