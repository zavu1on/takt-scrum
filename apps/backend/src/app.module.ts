import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { OriginGuard } from './auth/origin.guard.js';
import { SessionGuard } from './auth/session.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { ClockModule } from './clock/clock.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import { AppConfig } from './config/app-config.service.js';
import { HealthModule } from './health/health.module.js';
import { CheckInsModule } from './modules/check-ins/check-ins.module.js';
import { IssuesModule } from './modules/issues/issues.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { PulseModule } from './modules/pulse/pulse.module.js';
import { RetroModule } from './modules/retro/retro.module.js';
import { SprintsModule } from './modules/sprints/sprints.module.js';
import { ProfileModule } from './modules/profile/profile.module.js';
import { StorageModule } from './storage/storage.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.logLevel,
          genReqId: (req, res) => {
            const incoming = req.headers['x-request-id'];
            const id = typeof incoming === 'string' && incoming !== '' ? incoming : randomUUID();
            res.setHeader('x-request-id', id);
            return id;
          },
          customProps: (req) => ({ request_id: req.id }),
          transport: config.nodeEnv === 'development' ? { target: 'pino-pretty' } : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        throttlers: [{ ttl: config.throttleTtlMs, limit: config.throttleLimit }],
      }),
    }),
    ClockModule,
    PrismaModule,
    StorageModule,
    AuthModule,
    ProfileModule,
    OrganizationsModule,
    ProjectsModule,
    IssuesModule,
    SprintsModule,
    CheckInsModule,
    PulseModule,
    NotificationsModule,
    RetroModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AppModule {}
