import { Module, type OnModuleInit } from '@nestjs/common';
import { JobScheduler } from '../../jobs/job-scheduler.js';
import { JobsModule } from '../../jobs/jobs.module.js';
import { MailModule } from '../../mail/mail.module.js';
import { StorageModule } from '../../storage/storage.module.js';
import { Clock } from './application/ports/clock.js';
import { InvitationLinks } from './application/ports/invitation-links.js';
import { InvitationMailer } from './application/ports/invitation-mailer.js';
import { InvitationRepository } from './application/ports/invitation.repository.js';
import { InvitationTokens } from './application/ports/invitation-tokens.js';
import { MemberDepartureHandlers } from './application/member-departure-handlers.js';
import { FindActiveMembershipUseCase } from './application/use-cases/find-active-membership.use-case.js';
import { MembershipLookup } from './application/ports/membership-lookup.js';
import { OrganizationRepository } from './application/ports/organization.repository.js';
import { UserDirectory } from './application/ports/user-directory.js';
import { AcceptInvitationUseCase } from './application/use-cases/accept-invitation.use-case.js';
import { DeclineInvitationUseCase } from './application/use-cases/decline-invitation.use-case.js';
import { ListIncomingInvitationsUseCase } from './application/use-cases/list-incoming-invitations.use-case.js';
import { ViewInvitationByTokenUseCase } from './application/use-cases/view-invitation-by-token.use-case.js';
import { ChangeMemberRoleUseCase } from './application/use-cases/change-member-role.use-case.js';
import { DepartAllOrganizationsUseCase } from './application/use-cases/depart-all-organizations.use-case.js';
import { ExpireInvitationsUseCase } from './application/use-cases/expire-invitations.use-case.js';
import { FindBlockingOwnershipsUseCase } from './application/use-cases/find-blocking-ownerships.use-case.js';
import { CheckSlugAvailabilityUseCase } from './application/use-cases/check-slug-availability.use-case.js';
import { CreateOrganizationUseCase } from './application/use-cases/create-organization.use-case.js';
import { GetInvitationLinkUseCase } from './application/use-cases/get-invitation-link.use-case.js';
import { GetOrganizationLogoUseCase } from './application/use-cases/get-organization-logo.use-case.js';
import { GetOrganizationUseCase } from './application/use-cases/get-organization.use-case.js';
import { InviteMembersUseCase } from './application/use-cases/invite-members.use-case.js';
import { LeaveOrganizationUseCase } from './application/use-cases/leave-organization.use-case.js';
import { ListActiveMembersUseCase } from './application/use-cases/list-active-members.use-case.js';
import { ListMembersUseCase } from './application/use-cases/list-members.use-case.js';
import { ListSentInvitationsUseCase } from './application/use-cases/list-sent-invitations.use-case.js';
import { ListOrganizationSettingsUseCase } from './application/use-cases/list-organization-settings.use-case.js';
import { ListMyOrganizationsUseCase } from './application/use-cases/list-my-organizations.use-case.js';
import { RecordVisitUseCase } from './application/use-cases/record-visit.use-case.js';
import { ResendInvitationUseCase } from './application/use-cases/resend-invitation.use-case.js';
import { RevokeInvitationUseCase } from './application/use-cases/revoke-invitation.use-case.js';
import { RemoveMemberUseCase } from './application/use-cases/remove-member.use-case.js';
import { RemoveOrganizationLogoUseCase } from './application/use-cases/remove-organization-logo.use-case.js';
import { TransferOwnershipUseCase } from './application/use-cases/transfer-ownership.use-case.js';
import { UpdateOrganizationSettingsUseCase } from './application/use-cases/update-organization-settings.use-case.js';
import { UploadOrganizationLogoUseCase } from './application/use-cases/upload-organization-logo.use-case.js';
import { AppConfig } from '../../config/app-config.service.js';
import { AppInvitationLinks } from './infrastructure/app-invitation-links.js';
import { AuthUserDirectory } from './infrastructure/auth-user-directory.js';
import { HmacInvitationTokens } from './infrastructure/hmac-invitation-tokens.js';
import { MailQueueInvitationMailer } from './infrastructure/mail-queue-invitation-mailer.js';
import { PrismaInvitationRepository } from './infrastructure/prisma-invitation.repository.js';
import { PrismaMembershipLookup } from './infrastructure/prisma-membership-lookup.js';
import { PrismaOrganizationRepository } from './infrastructure/prisma-organization.repository.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { OrganizationAccessGuard } from './presentation/organization-access.guard.js';
import { InvitationTokensController } from './presentation/invitation-tokens.controller.js';
import { MyInvitationsController } from './presentation/my-invitations.controller.js';
import { MembersController } from './presentation/members.controller.js';
import { OrganizationInvitationsController } from './presentation/organization-invitations.controller.js';
import { OrganizationLogosController } from './presentation/organization-logos.controller.js';
import { OrganizationsController } from './presentation/organizations.controller.js';

/** Organizations bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [JobsModule, StorageModule, MailModule.register()],
  controllers: [
    OrganizationsController,
    OrganizationLogosController,
    MembersController,
    OrganizationInvitationsController,
    InvitationTokensController,
    MyInvitationsController,
  ],
  providers: [
    { provide: OrganizationRepository, useClass: PrismaOrganizationRepository },
    { provide: UserDirectory, useClass: AuthUserDirectory },
    { provide: MembershipLookup, useClass: PrismaMembershipLookup },
    { provide: Clock, useClass: SystemClock },
    { provide: InvitationRepository, useClass: PrismaInvitationRepository },
    {
      provide: InvitationTokens,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => new HmacInvitationTokens(config.betterAuthSecret),
    },
    { provide: InvitationLinks, useClass: AppInvitationLinks },
    { provide: InvitationMailer, useClass: MailQueueInvitationMailer },
    OrganizationAccessGuard,
    MemberDepartureHandlers,
    CreateOrganizationUseCase,
    CheckSlugAvailabilityUseCase,
    ListMyOrganizationsUseCase,
    ListOrganizationSettingsUseCase,
    GetOrganizationUseCase,
    UpdateOrganizationSettingsUseCase,
    RecordVisitUseCase,
    UploadOrganizationLogoUseCase,
    RemoveOrganizationLogoUseCase,
    GetOrganizationLogoUseCase,
    LeaveOrganizationUseCase,
    TransferOwnershipUseCase,
    ListMembersUseCase,
    ListActiveMembersUseCase,
    ChangeMemberRoleUseCase,
    RemoveMemberUseCase,
    InviteMembersUseCase,
    ListSentInvitationsUseCase,
    ResendInvitationUseCase,
    RevokeInvitationUseCase,
    GetInvitationLinkUseCase,
    ViewInvitationByTokenUseCase,
    AcceptInvitationUseCase,
    DeclineInvitationUseCase,
    ListIncomingInvitationsUseCase,
    ExpireInvitationsUseCase,
    FindBlockingOwnershipsUseCase,
    DepartAllOrganizationsUseCase,
    FindActiveMembershipUseCase,
  ],
  exports: [
    OrganizationAccessGuard,
    MembershipLookup,
    MemberDepartureHandlers,
    GetOrganizationUseCase,
    ListOrganizationSettingsUseCase,
    ListMembersUseCase,
    ListActiveMembersUseCase,
    FindBlockingOwnershipsUseCase,
    DepartAllOrganizationsUseCase,
    FindActiveMembershipUseCase,
  ],
})
export class OrganizationsModule implements OnModuleInit {
  constructor(
    private readonly scheduler: JobScheduler,
    private readonly expireInvitations: ExpireInvitationsUseCase,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({
      name: 'expire-invitations',
      // A term ends at a moment, not on a day, so the time zone of an organization does not matter.
      cron: '0 3 * * *',
      run: () => this.expireInvitations.execute(),
    });
  }
}
