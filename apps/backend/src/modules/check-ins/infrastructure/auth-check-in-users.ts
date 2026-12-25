import { Injectable } from '@nestjs/common';
import { createUserDirectory, type UserDirectory } from '../../../auth/user-directory.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type CheckInUser, CheckInUsers } from '../application/ports/check-in-users.js';

/** The users port on the helper that the `auth` module owns. */
@Injectable()
export class AuthCheckInUsers extends CheckInUsers {
  private readonly directory: UserDirectory;

  constructor(prisma: PrismaService) {
    super();
    this.directory = createUserDirectory(prisma);
  }

  async findByIds(ids: readonly string[]): Promise<CheckInUser[]> {
    const users = await this.directory.findByIds(ids);
    return users.map((user) => ({ userId: user.id, name: user.name, avatarUrl: user.avatarUrl }));
  }
}
