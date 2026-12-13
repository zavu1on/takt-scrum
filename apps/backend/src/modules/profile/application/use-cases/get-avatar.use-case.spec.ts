import { beforeEach, describe, expect, it } from 'vitest';
import { ObjectKey } from '../../../../storage/domain/object-key.js';
import { InMemoryObjectStorage } from '../../../../storage/testing/in-memory-object-storage.js';
import { AvatarNotFoundError } from '../../domain/profile.errors.js';
import { GetAvatarUseCase } from './get-avatar.use-case.js';

const AVATAR_ID = '0190a000-0000-7000-8000-0000000000aa';

describe('GetAvatarUseCase', () => {
  let storage: InMemoryObjectStorage;
  let useCase: GetAvatarUseCase;

  beforeEach(() => {
    storage = new InMemoryObjectStorage();
    useCase = new GetAvatarUseCase(storage);
  });

  it('returns the stored object', async () => {
    await storage.put(ObjectKey.of(`avatars/${AVATAR_ID}.webp`), Buffer.from('xyz'), 'image/webp');

    const object = await useCase.execute({ avatarId: AVATAR_ID });

    expect(object.size).toBe(3);
  });

  it('fails for an avatar that was never stored', async () => {
    await expect(useCase.execute({ avatarId: AVATAR_ID })).rejects.toThrow(AvatarNotFoundError);
  });

  it('fails for an id that is not a UUID instead of building a storage key', async () => {
    await expect(useCase.execute({ avatarId: '../secret' })).rejects.toThrow(AvatarNotFoundError);
  });
});
