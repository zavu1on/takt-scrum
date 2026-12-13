import { beforeEach, describe, expect, it } from 'vitest';
import { ObjectKey } from '../../../../storage/domain/object-key.js';
import { InMemoryObjectStorage } from '../../../../storage/testing/in-memory-object-storage.js';
import { ExternalAvatar, StoredAvatar } from '../../domain/avatar.js';
import { Locales, Themes } from '../../domain/preferences.js';
import { UserProfileNotFoundError } from '../../domain/profile.errors.js';
import { UserProfile } from '../../domain/user-profile.js';
import { InMemoryUserProfileRepository } from '../../testing/in-memory-user-profile.repository.js';
import { RemoveAvatarUseCase } from './remove-avatar.use-case.js';

const ANNA_ID = '0190a000-0000-7000-8000-000000000001';
const AVATAR_ID = '0190a000-0000-7000-8000-0000000000aa';

function anna(avatar: StoredAvatar | ExternalAvatar | null) {
  return UserProfile.restore({
    id: ANNA_ID,
    email: 'anna@example.com',
    name: 'Анна',
    timezone: 'Europe/Moscow',
    locale: Locales.Ru,
    theme: Themes.System,
    avatar,
    hasPassword: true,
    deletedAt: null,
  });
}

describe('RemoveAvatarUseCase', () => {
  let repository: InMemoryUserProfileRepository;
  let storage: InMemoryObjectStorage;
  let useCase: RemoveAvatarUseCase;

  beforeEach(() => {
    repository = new InMemoryUserProfileRepository();
    storage = new InMemoryObjectStorage();
    useCase = new RemoveAvatarUseCase(repository, storage);
  });

  it('removes an uploaded avatar together with its object', async () => {
    await repository.save(anna(new StoredAvatar(AVATAR_ID)));
    await storage.put(ObjectKey.of(`avatars/${AVATAR_ID}.webp`), Buffer.from('x'), 'image/webp');

    const profile = await useCase.execute({ userId: ANNA_ID });

    expect(profile.avatar).toBeNull();
    expect((await repository.findById(ANNA_ID))?.avatar).toBeNull();
    expect(storage.keys()).toEqual([]);
  });

  it('removes an external avatar and touches no object', async () => {
    await repository.save(anna(new ExternalAvatar('https://avatars.githubusercontent.com/u/1')));

    const profile = await useCase.execute({ userId: ANNA_ID });

    expect(profile.avatar).toBeNull();
  });

  it('fails for a user without a profile', async () => {
    await expect(useCase.execute({ userId: ANNA_ID })).rejects.toThrow(UserProfileNotFoundError);
  });
});
