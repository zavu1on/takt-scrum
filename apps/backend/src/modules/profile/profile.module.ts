import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { StorageModule } from '../../storage/storage.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { OrganizationMemberships } from './application/ports/organization-memberships.js';
import { OrganizationsMembershipsAdapter } from './infrastructure/organizations-memberships.adapter.js';
import { Clock } from './application/ports/clock.js';
import { PasswordVerifier } from './application/ports/password-verifier.js';
import { UserProfileRepository } from './application/ports/user-profile.repository.js';
import { DeleteAccountUseCase } from './application/use-cases/delete-account.use-case.js';
import { GetAvatarUseCase } from './application/use-cases/get-avatar.use-case.js';
import { RemoveAvatarUseCase } from './application/use-cases/remove-avatar.use-case.js';
import { UploadAvatarUseCase } from './application/use-cases/upload-avatar.use-case.js';
import { UpdateProfileUseCase } from './application/use-cases/update-profile.use-case.js';
import { Argon2PasswordVerifier } from './infrastructure/argon2-password-verifier.js';
import { PrismaUserProfileRepository } from './infrastructure/prisma-user-profile.repository.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { AvatarController } from './presentation/avatar.controller.js';
import { ProfileController } from './presentation/profile.controller.js';

/** Profile bounded context. Avatar files go through the `ObjectStorage` port of `StorageModule`. */
@Module({
  imports: [AuthModule, StorageModule, OrganizationsModule],
  controllers: [ProfileController, AvatarController],
  providers: [
    { provide: UserProfileRepository, useClass: PrismaUserProfileRepository },
    { provide: PasswordVerifier, useClass: Argon2PasswordVerifier },
    { provide: OrganizationMemberships, useClass: OrganizationsMembershipsAdapter },
    { provide: Clock, useClass: SystemClock },
    UpdateProfileUseCase,
    DeleteAccountUseCase,
    UploadAvatarUseCase,
    RemoveAvatarUseCase,
    GetAvatarUseCase,
  ],
})
export class ProfileModule {}
