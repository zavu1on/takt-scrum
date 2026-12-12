import { Injectable } from '@nestjs/common';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import type { StoredObject } from '../../../../storage/domain/stored-object.js';
import { LogoNotFoundError } from '../../domain/organizations.errors.js';
import { organizationLogoObjectKey } from '../organization-logo-object-key.js';

export interface GetOrganizationLogoCommand {
  logoId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Reads an uploaded logo for serving. */
@Injectable()
export class GetOrganizationLogoUseCase {
  constructor(private readonly storage: ObjectStorage) {}

  /**
   * @returns the object; the caller must consume its stream
   * @throws LogoNotFoundError when the id is not a UUID or no such file exists
   */
  async execute(command: GetOrganizationLogoCommand): Promise<StoredObject> {
    // Check the id first: a bad id must give 404, not a key error.
    if (!UUID.test(command.logoId)) throw new LogoNotFoundError('Logo not found');
    const object = await this.storage.get(organizationLogoObjectKey(command.logoId));
    if (object === null) throw new LogoNotFoundError('Logo not found');
    return object;
  }
}
