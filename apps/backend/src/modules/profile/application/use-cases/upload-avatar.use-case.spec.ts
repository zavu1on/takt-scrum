import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectKey } from '../../../../storage/domain/object-key.js';
import { InMemoryObjectStorage } from '../../../../storage/testing/in-memory-object-storage.js';
import { ExternalAvatar, StoredAvatar } from '../../domain/avatar.js';
import { Locales, Themes } from '../../domain/preferences.js';
import { InvalidAvatarImageError, UserProfileNotFoundError } from '../../domain/profile.errors.js';
import { UserProfile } from '../../domain/user-profile.js';
import { FakeImageProcessor } from '../../../../storage/testing/fake-image-processor.js';
import { InMemoryUserProfileRepository } from '../../testing/in-memory-user-profile.repository.js';
import { UploadAvatarUseCase } from './upload-avatar.use-case.js';

const ANNA_ID = '0190a000-0000-7000-8000-000000000001';
const OLD_AVATAR_ID = '0190a000-0000-7000-8000-0000000000aa';
const PHOTO = Buffer.concat([FakeImageProcessor.VALID_IMAGE, Buffer.from('-bytes')]);

class FailingDeleteStorage extends InMemoryObjectStorage {
  override delete(): Promise<void> {
    return Promise.reject(new Error('storage is down'));
  }
}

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

describe('UploadAvatarUseCase', () => {
  let repository: InMemoryUserProfileRepository;
  let storage: InMemoryObjectStorage;

  const build = (objects = storage) =>
    new UploadAvatarUseCase(repository, objects, new FakeImageProcessor());

  beforeEach(() => {
    repository = new InMemoryUserProfileRepository();
    storage = new InMemoryObjectStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores the normalized image and gives the profile a new address', async () => {
    await repository.save(anna(null));

    const profile = await build().execute({ userId: ANNA_ID, file: PHOTO });

    expect(profile.avatar).toBeInstanceOf(StoredAvatar);
    expect(profile.avatar?.url).toMatch(/^\/api\/avatars\/[0-9a-f-]{36}$/);
    const avatarId = (profile.avatar as StoredAvatar).avatarId;
    const object = await storage.get(ObjectKey.of(`avatars/${avatarId}.webp`));
    expect(object?.contentType).toBe('image/webp');
    expect((await repository.findById(ANNA_ID))?.avatar?.url).toBe(profile.avatar?.url);
  });

  it('deletes the previous object when the avatar is replaced', async () => {
    await repository.save(anna(new StoredAvatar(OLD_AVATAR_ID)));
    await storage.put(ObjectKey.of(`avatars/${OLD_AVATAR_ID}.webp`), PHOTO, 'image/webp');

    const profile = await build().execute({ userId: ANNA_ID, file: PHOTO });

    expect(profile.avatar?.url).not.toBe(`/api/avatars/${OLD_AVATAR_ID}`);
    expect(storage.keys()).toEqual([`avatars/${(profile.avatar as StoredAvatar).avatarId}.webp`]);
  });

  it('succeeds and logs when the previous object cannot be deleted', async () => {
    const warn = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const failing = new FailingDeleteStorage();
    await repository.save(anna(new StoredAvatar(OLD_AVATAR_ID)));

    const profile = await build(failing).execute({ userId: ANNA_ID, file: PHOTO });

    expect((await repository.findById(ANNA_ID))?.avatar?.url).toBe(profile.avatar?.url);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('keeps the avatar and stores nothing when the file is not an image', async () => {
    await repository.save(anna(new StoredAvatar(OLD_AVATAR_ID)));

    await expect(
      build().execute({ userId: ANNA_ID, file: Buffer.from('plain text') }),
    ).rejects.toThrow(InvalidAvatarImageError);

    expect((await repository.findById(ANNA_ID))?.avatar?.url).toBe(`/api/avatars/${OLD_AVATAR_ID}`);
    expect(storage.keys()).toEqual([]);
  });

  it('fails for a user without a profile', async () => {
    await expect(build().execute({ userId: ANNA_ID, file: PHOTO })).rejects.toThrow(
      UserProfileNotFoundError,
    );
  });
});
