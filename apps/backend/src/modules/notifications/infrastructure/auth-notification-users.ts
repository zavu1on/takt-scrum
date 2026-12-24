import { Injectable } from '@nestjs/common';
import { createUserDirectory, type UserDirectory } from '../../../auth/user-directory.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type NotificationUser,
  NotificationUsers,
} from '../application/ports/notification-users.js';

/** The users port on the helper that the `auth` module owns. */
@Injectable()
export class AuthNotificationUsers extends NotificationUsers {
  private readonly directory: UserDirectory;

  constructor(prisma: PrismaService) {
    super();
    this.directory = createUserDirectory(prisma);
  }

  async findByIds(ids: readonly string[]): Promise<NotificationUser[]> {
    const users = await this.directory.findByIds(ids);
    return users.map((user) => ({ userId: user.id, name: user.name, avatarUrl: user.avatarUrl }));
  }
}
