import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  NotificationRepository,
  type RemovedNotifications,
  type VisibleNotifications,
} from '../application/ports/notification.repository.js';
import type { Notification } from '../domain/notification.js';
import { notificationMapper, type NotificationRow } from './notification.mapper.js';

/** The columns under the names of `NotificationRow`. */
const COLUMNS = Prisma.sql`id, organization_id AS "organizationId", project_id AS "projectId",
  user_id AS "userId", actor_id AS "actorId", type, entity_type AS "entityType",
  entity_id AS "entityId", comment_id AS "commentId", day, payload, read_at AS "readAt",
  created_at AS "createdAt"`;

/** The one condition of what a user sees. Every read and "read all" is built on it. */
function isVisible({ userId, organizationId, projectIds }: VisibleNotifications): Prisma.Sql {
  return Prisma.sql`user_id = ${userId}::uuid AND organization_id = ${organizationId}::uuid
    AND project_id = ANY(${[...projectIds]}::uuid[])`;
}

function isRemoved(removed: RemovedNotifications): Prisma.Sql {
  if ('commentId' in removed) return Prisma.sql`comment_id = ${removed.commentId}::uuid`;
  if ('issueId' in removed) {
    return Prisma.sql`entity_type = 'issue' AND entity_id = ${removed.issueId}::uuid`;
  }
  return Prisma.sql`organization_id = ${removed.organizationId}::uuid
    AND user_id = ANY(${[...removed.userIds]}::uuid[])`;
}

@Injectable()
export class PrismaNotificationRepository extends NotificationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(notifications: readonly Notification[]): Promise<void> {
    if (notifications.length === 0) return;
    await this.prisma.db.notification.createMany({
      data: notifications.map((notification) => notificationMapper.toColumns(notification)),
      // A conflict of the daily key means that the user has been told today. The only other unique
      // key is the id, a UUID v7 that does not repeat, so no real error is hidden.
      skipDuplicates: true,
    });
  }

  async latest(visible: VisibleNotifications, limit: number): Promise<Notification[]> {
    const rows = await this.prisma.db.$queryRaw<NotificationRow[]>`
      SELECT ${COLUMNS} FROM notifications
      WHERE ${isVisible(visible)}
      ORDER BY id DESC
      LIMIT ${limit}`;
    return rows.map((row) => notificationMapper.toDomain(row));
  }

  async countUnread(visible: VisibleNotifications): Promise<number> {
    const [row] = await this.prisma.db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM notifications
      WHERE ${isVisible(visible)} AND read_at IS NULL`;
    return row!.count;
  }

  async findOwn(id: string, userId: string, organizationId: string): Promise<Notification | null> {
    const row = await this.prisma.db.notification.findFirst({
      where: { id, userId, organizationId },
    });
    return row === null ? null : notificationMapper.toDomain(row);
  }

  async saveRead(notification: Notification): Promise<void> {
    // The condition keeps the first time when two requests mark it at once.
    await this.prisma.db.notification.updateMany({
      where: { id: notification.id, readAt: null },
      data: { readAt: notification.readAt },
    });
  }

  async markReadThrough(
    visible: VisibleNotifications,
    through: string,
    readAt: Date,
  ): Promise<void> {
    // Every bulk change locks its rows in the order of ids, so two of them cannot deadlock.
    await this.prisma.db.$executeRaw`
      UPDATE notifications SET read_at = ${readAt}
      WHERE id IN (
        SELECT id FROM notifications
        WHERE ${isVisible(visible)} AND read_at IS NULL AND id <= ${through}::uuid
        ORDER BY id
        FOR UPDATE
      )`;
  }

  async remove(removed: RemovedNotifications): Promise<void> {
    // The same lock order as in `markReadThrough`.
    await this.prisma.db.$executeRaw`
      DELETE FROM notifications
      WHERE id IN (
        SELECT id FROM notifications
        WHERE ${isRemoved(removed)}
        ORDER BY id
        FOR UPDATE
      )`;
  }
}
