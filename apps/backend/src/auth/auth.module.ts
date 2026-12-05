import { Module } from '@nestjs/common';
import { MeController } from './me.controller.js';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AUTH } from './auth.constants.js';
import { createAuth } from './create-auth.js';
import { LoginAttemptLimiter } from './login-attempts/login-attempt-limiter.js';

@Module({
  controllers: [MeController],
  providers: [
    {
      provide: AUTH,
      inject: [PrismaService, AppConfig],
      useFactory: (prisma: PrismaService, config: AppConfig) =>
        createAuth({
          prisma,
          nodeEnv: config.nodeEnv,
          secret: config.betterAuthSecret,
          baseURL: config.betterAuthUrl,
          rateLimitMax: config.authRateLimitMax,
          loginAttempts: new LoginAttemptLimiter(),
        }),
    },
  ],
  exports: [AUTH],
})
export class AuthModule {}
