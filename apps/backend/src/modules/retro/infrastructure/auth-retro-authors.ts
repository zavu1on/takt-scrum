import { Injectable } from '@nestjs/common';
import { createUserDirectory, type UserDirectory } from '../../../auth/user-directory.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ListActiveMembersUseCase } from '../../organizations/application/use-cases/list-active-members.use-case.js';
import { type RetroAuthor, RetroAuthors } from '../application/ports/retro-authors.js';

/** Names come from the helper of the `auth` module, memberships from the organizations context. */
@Injectable()
export class AuthRetroAuthors extends RetroAuthors {
  private readonly directory: UserDirectory;

  constructor(
    prisma: PrismaService,
    private readonly listActiveMembers: ListActiveMembersUseCase,
  ) {
    super();
    this.directory = createUserDirectory(prisma);
  }

  async findByIds(ids: readonly string[]): Promise<RetroAuthor[]> {
    const users = await this.directory.findByIds(ids);
    return users.map((user) => ({ userId: user.id, name: user.name, avatarUrl: user.avatarUrl }));
  }

  async activeMembersAmong(organizationId: string, userIds: readonly string[]): Promise<string[]> {
    const members = await this.listActiveMembers.execute({ organizationId });
    const active = new Set(members.map((member) => member.user.id));
    return userIds.filter((id) => active.has(id));
  }
}
