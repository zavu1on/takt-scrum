import { Injectable } from '@nestjs/common';
import { createUserDirectory, type UserDirectory } from '../../../auth/user-directory.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type SprintUser,
  SprintUserDirectory,
} from '../application/ports/sprint-user-directory.js';

/** The user directory port on the helper that the `auth` module owns. */
@Injectable()
export class AuthSprintUserDirectory extends SprintUserDirectory {
  private readonly directory: UserDirectory;

  constructor(prisma: PrismaService) {
    super();
    this.directory = createUserDirectory(prisma);
  }

  async findByIds(ids: readonly string[]): Promise<SprintUser[]> {
    const users = await this.directory.findByIds(ids);
    return users.map((user) => ({
      userId: user.id,
      name: user.name,
      avatarUrl: user.avatarUrl,
    }));
  }
}
