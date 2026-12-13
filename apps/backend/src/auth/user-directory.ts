import type { PrismaService } from '../prisma/prisma.service.js';

/** The part of a user that other contexts may read. */
export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  locale: string;
  timezone: string;
  emailVerified: boolean;
}

/** Read access to users for other contexts. Deleted users are never returned. */
export interface UserDirectory {
  findByIds(ids: readonly string[]): Promise<DirectoryUser[]>;
  /** Matches the email without regard to case. */
  findByEmail(email: string): Promise<DirectoryUser | null>;
}

const SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  locale: true,
  timezone: true,
  emailVerified: true,
} as const;

export function createUserDirectory(prisma: PrismaService): UserDirectory {
  return {
    findByIds: (ids) =>
      ids.length === 0
        ? Promise.resolve([])
        : prisma.db.user.findMany({
            where: { id: { in: [...ids] }, deletedAt: null },
            select: SELECT,
          }),
    findByEmail: (email) =>
      prisma.db.user.findFirst({
        where: { email: { equals: email.trim(), mode: 'insensitive' }, deletedAt: null },
        select: SELECT,
      }),
  };
}
