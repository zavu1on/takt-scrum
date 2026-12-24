import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type NotificationsResponse,
  notificationsResponseSchema,
  type ReadAllNotificationsRequest,
  readAllNotificationsRequestSchema,
} from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { ListNotificationsUseCase } from '../application/use-cases/list-notifications.use-case.js';
import { MarkAllNotificationsReadUseCase } from '../application/use-cases/mark-all-notifications-read.use-case.js';
import { MarkNotificationReadUseCase } from '../application/use-cases/mark-notification-read.use-case.js';
import { notificationIdOf } from './notification-id-param.js';
import { toNotificationsResponse } from './notification.mapper.js';

/** The notifications of the current user in an organization. */
@ApiTags('notifications')
@Controller('organizations/:orgId/notifications')
@OrganizationRoute()
export class NotificationsController {
  constructor(
    private readonly listNotifications: ListNotificationsUseCase,
    private readonly markNotificationRead: MarkNotificationReadUseCase,
    private readonly markAllNotificationsRead: MarkAllNotificationsReadUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: notificationsResponseSchema })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
  ): Promise<NotificationsResponse> {
    const list = await this.listNotifications.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      userId: user.id,
    });
    return toNotificationsResponse(list);
  }

  @Put(':notificationId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @Param('notificationId') notificationId: string,
  ): Promise<void> {
    await this.markNotificationRead.execute({
      organizationId: actor.organizationId,
      userId: user.id,
      notificationId: notificationIdOf(notificationId),
    });
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async markAllRead(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @Body({ schema: readAllNotificationsRequestSchema }) body: ReadAllNotificationsRequest,
  ): Promise<void> {
    await this.markAllNotificationsRead.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      userId: user.id,
      through: body.through,
    });
  }
}
