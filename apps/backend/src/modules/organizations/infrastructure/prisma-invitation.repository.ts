import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { InvitationRepository } from '../application/ports/invitation.repository.js';
import type { Invitation } from '../domain/invitation.js';
import { AlreadyInvitedError } from '../domain/organizations.errors.js';
import { invitationMapper } from './invitation.mapper.js';

@Injectable()
export class PrismaInvitationRepository extends InvitationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Invitation | null> {
    const row = await this.prisma.db.invitation.findUnique({ where: { id } });
    return row === null ? null : invitationMapper.toDomain(row);
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const row = await this.prisma.db.invitation.findUnique({ where: { tokenHash } });
    return row === null ? null : invitationMapper.toDomain(row);
  }

  async findPendingByEmails(
    organizationId: string,
    emails: readonly string[],
  ): Promise<Invitation[]> {
    const rows = await this.prisma.db.invitation.findMany({
      where: { organizationId, status: 'pending', email: { in: [...emails] } },
    });
    return rows.map((row) => invitationMapper.toDomain(row));
  }

  async findPendingByEmail(email: string): Promise<Invitation[]> {
    const rows = await this.prisma.db.invitation.findMany({
      where: { email, status: 'pending' },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => invitationMapper.toDomain(row));
  }

  async listByOrganization(organizationId: string): Promise<Invitation[]> {
    const rows = await this.prisma.db.invitation.findMany({
      where: { organizationId, status: { not: 'accepted' } },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => invitationMapper.toDomain(row));
  }

  async expireOverdue(now: Date): Promise<void> {
    await this.prisma.db.invitation.updateMany({
      where: { status: 'pending', expiresAt: { lte: now } },
      data: { status: 'expired' },
    });
  }

  async save(invitation: Invitation): Promise<void> {
    const columns = invitationMapper.toColumns(invitation);
    try {
      await this.prisma.db.invitation.upsert({
        where: { id: invitation.id },
        create: { id: invitation.id, ...columns },
        update: columns,
      });
    } catch (error) {
      if (isPendingClash(error)) throw new AlreadyInvitedError([invitation.email]);
      throw error;
    }
  }

  async saveAll(invitations: readonly Invitation[]): Promise<void> {
    for (const invitation of invitations) await this.save(invitation);
  }
}

/** The partial unique index of pending invitations is violated: another request invited the email first. */
function isPendingClash(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    !JSON.stringify(error.meta ?? {}).includes('token_hash')
  );
}
