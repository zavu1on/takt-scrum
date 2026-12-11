import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { UserProfileRepository } from '../application/ports/user-profile.repository.js';
import type { UserProfile } from '../domain/user-profile.js';
import { CREDENTIAL_PROVIDER_ID, userProfileMapper } from './user-profile.mapper.js';

@Injectable()
export class PrismaUserProfileRepository extends UserProfileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<UserProfile | null> {
    const row = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: {
        accounts: { select: { providerId: true }, where: { providerId: CREDENTIAL_PROVIDER_ID } },
      },
    });
    return row === null ? null : userProfileMapper.toDomain(row);
  }

  /**
   * A deleted profile has no sessions, so the mark and the end of the sessions happen in one
   * transaction.
   */
  async save(profile: UserProfile): Promise<void> {
    const update = this.prisma.user.update({
      where: { id: profile.id },
      data: userProfileMapper.toColumns(profile),
    });
    if (profile.deletedAt === null) {
      await update;
      return;
    }
    await this.prisma.$transaction([
      update,
      this.prisma.session.deleteMany({ where: { userId: profile.id } }),
    ]);
  }
}
