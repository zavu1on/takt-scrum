import { Injectable } from '@nestjs/common';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import type { StoredObject } from '../../../../storage/domain/stored-object.js';
import { AvatarNotFoundError } from '../../domain/profile.errors.js';
import { avatarObjectKey } from '../avatar-object-key.js';

export interface GetAvatarCommand {
  avatarId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Reads an uploaded avatar for serving. */
@Injectable()
export class GetAvatarUseCase {
  constructor(private readonly storage: ObjectStorage) {}

  /**
   * @returns the object; the caller must consume its stream
   * @throws AvatarNotFoundError when the id is not a UUID or no such file exists
   */
  async execute(command: GetAvatarCommand): Promise<StoredObject> {
    // Check the id first: a bad id must give 404, not a key error.
    if (!UUID.test(command.avatarId)) throw new AvatarNotFoundError('Avatar not found');
    const object = await this.storage.get(avatarObjectKey(command.avatarId));
    if (object === null) throw new AvatarNotFoundError('Avatar not found');
    return object;
  }
}
