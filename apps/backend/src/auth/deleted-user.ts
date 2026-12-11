import type { PrismaService } from '../prisma/prisma.service.js';

/** Tells whether a user has deleted the account. Deleted users keep their rows but cannot sign in. */
export type IsDeletedUser = (by: { email: string } | { userId: string }) => Promise<boolean>;

export function createIsDeletedUser(prisma: PrismaService): IsDeletedUser {
  return async (by) => {
    const where = 'email' in by ? { email: by.email.trim().toLowerCase() } : { id: by.userId };
    const user = await prisma.user.findFirst({ where, select: { deletedAt: true } });
    return user?.deletedAt != null;
  };
}
