import { Injectable } from '@nestjs/common';
import {
  createUserDirectory,
  type UserDirectory as AuthDirectory,
} from '../../../auth/user-directory.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type DirectoryUser, UserDirectory } from '../application/ports/user-directory.js';

/** The user directory port on the helper that the `auth` module owns. */
@Injectable()
export class AuthUserDirectory extends UserDirectory {
  private readonly directory: AuthDirectory;

  constructor(prisma: PrismaService) {
    super();
    this.directory = createUserDirectory(prisma);
  }

  findByIds(ids: readonly string[]): Promise<DirectoryUser[]> {
    return this.directory.findByIds(ids);
  }

  findByEmail(email: string): Promise<DirectoryUser | null> {
    return this.directory.findByEmail(email);
  }
}
