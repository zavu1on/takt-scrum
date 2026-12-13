import { beforeEach, describe, expect, it } from 'vitest';
import { Locales, Themes } from '../../domain/preferences.js';
import { InvalidTimeZoneError, UserProfileNotFoundError } from '../../domain/profile.errors.js';
import { UserProfile } from '../../domain/user-profile.js';
import { InMemoryUserProfileRepository } from '../../testing/in-memory-user-profile.repository.js';
import { UpdateProfileUseCase } from './update-profile.use-case.js';

const ANNA_ID = '0190a000-0000-7000-8000-000000000001';

describe('UpdateProfileUseCase', () => {
  let repository: InMemoryUserProfileRepository;
  let useCase: UpdateProfileUseCase;

  beforeEach(async () => {
    repository = new InMemoryUserProfileRepository();
    useCase = new UpdateProfileUseCase(repository);
    await repository.save(
      UserProfile.restore({
        id: ANNA_ID,
        email: 'anna@example.com',
        name: 'Анна',
        timezone: 'Europe/Moscow',
        locale: Locales.Ru,
        theme: Themes.System,
        avatar: null,
        hasPassword: true,
        deletedAt: null,
      }),
    );
  });

  it('changes the given fields, saves them and keeps the others', async () => {
    const result = await useCase.execute({
      userId: ANNA_ID,
      name: '  Анна Ковалёва ',
      theme: Themes.Dark,
    });

    expect(result.name.value).toBe('Анна Ковалёва');
    expect(result.theme).toBe(Themes.Dark);
    const stored = await repository.findById(ANNA_ID);
    expect(stored?.name.value).toBe('Анна Ковалёва');
    expect(stored?.timezone.value).toBe('Europe/Moscow');
    expect(stored?.locale).toBe(Locales.Ru);
  });

  it('saves nothing when one of the values is invalid', async () => {
    await expect(
      useCase.execute({ userId: ANNA_ID, name: 'Борис', timezone: 'Mars/Olympus' }),
    ).rejects.toThrow(InvalidTimeZoneError);

    expect((await repository.findById(ANNA_ID))?.name.value).toBe('Анна');
  });

  it('fails for a user without a profile', async () => {
    await expect(useCase.execute({ userId: 'unknown', theme: Themes.Dark })).rejects.toThrow(
      UserProfileNotFoundError,
    );
  });
});
