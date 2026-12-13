import { Module } from '@nestjs/common';
import { AuthProvidersController } from './auth-providers.controller.js';
import { MeController } from './me.controller.js';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AUTH } from './auth.constants.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import { MailModule } from '../mail/mail.module.js';
import { createIsDeletedUser } from './deleted-user.js';
import { createAuth } from './create-auth.js';
import { LoginAttemptLimiter } from './login-attempts/login-attempt-limiter.js';

@Module({
  imports: [MailModule.register()],
  controllers: [MeController, AuthProvidersController],
  providers: [
    {
      provide: AUTH,
      inject: [PrismaService, AppConfig, MailQueue],
      useFactory: (prisma: PrismaService, config: AppConfig, mailQueue: MailQueue) =>
        createAuth({
          prisma,
          nodeEnv: config.nodeEnv,
          secret: config.betterAuthSecret,
          baseURL: config.betterAuthUrl,
          rateLimitMax: config.authRateLimitMax,
          loginAttempts: new LoginAttemptLimiter(),
          recoveryAttempts: new LoginAttemptLimiter(),
          mailQueue,
          isDeletedUser: createIsDeletedUser(prisma),
          github: config.github,
        }),
    },
  ],
  exports: [AUTH],
})
export class AuthModule {}
