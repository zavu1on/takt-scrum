import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { toNodeHandler } from 'better-auth/node';
import { Logger } from 'nestjs-pino';
import { AUTH } from './auth/auth.constants.js';
import type { Auth } from './auth/create-auth.js';
import { clientIpMiddleware } from './auth/client-ip.middleware.js';
import { requestTimeMiddleware } from './clock/request-time.middleware.js';
import { ServerClock } from './clock/server-clock.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { AppConfig } from './config/app-config.service.js';
import { CHECK_IN_ERROR_MAPPINGS } from './modules/check-ins/presentation/check-ins-error.mapping.js';
import { PULSE_ERROR_MAPPINGS } from './modules/pulse/presentation/pulse-error.mapping.js';
import { ORGANIZATION_ERROR_MAPPINGS } from './modules/organizations/presentation/organizations-error.mapping.js';
import { NOTIFICATION_ERROR_MAPPINGS } from './modules/notifications/presentation/notifications-error.mapping.js';
import { ISSUE_ERROR_MAPPINGS } from './modules/issues/presentation/issues-error.mapping.js';
import { RETRO_ERROR_MAPPINGS } from './modules/retro/presentation/retro-error.mapping.js';
import { SPRINT_ERROR_MAPPINGS } from './modules/sprints/presentation/sprints-error.mapping.js';
import { PROJECT_ERROR_MAPPINGS } from './modules/projects/presentation/projects-error.mapping.js';
import { PROFILE_ERROR_MAPPINGS } from './modules/profile/presentation/profile-error.mapping.js';

/** Shared by main.ts and integration tests so both run the same HTTP setup. */
export function configureApp(app: INestApplication) {
  const expressApp = app as NestExpressApplication;
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api');
  app.use(helmet());
  // Better Auth reads the raw body itself, so its routes must come before the JSON parser.
  // Not a wildcard path: the Node adapter of Better Auth drops the query string when `req.baseUrl`
  // holds the whole matched path, and the verification link needs its query.
  app.use('/api/auth', clientIpMiddleware, toNodeHandler(app.get<Auth>(AUTH)));
  expressApp.useBodyParser('json');
  // After the body parser, so the time does not depend on the events of the request stream.
  if (app.get(AppConfig).e2eClock) {
    app.use(requestTimeMiddleware(app.get(ServerClock)));
  }
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(
    new AllExceptionsFilter([
      ...PROFILE_ERROR_MAPPINGS,
      ...ORGANIZATION_ERROR_MAPPINGS,
      ...PROJECT_ERROR_MAPPINGS,
      ...ISSUE_ERROR_MAPPINGS,
      ...SPRINT_ERROR_MAPPINGS,
      ...NOTIFICATION_ERROR_MAPPINGS,
      ...CHECK_IN_ERROR_MAPPINGS,
      ...PULSE_ERROR_MAPPINGS,
      ...RETRO_ERROR_MAPPINGS,
    ]),
  );
  app.enableShutdownHooks();

  const config = new DocumentBuilder().setTitle('Takt API').setVersion('0.0.0').build();
  // The global prefix is not applied to Swagger routes, so it is part of the path here.
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
}
