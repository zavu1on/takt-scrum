import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';

/** Shared by main.ts and integration tests so both run the same HTTP setup. */
export function configureApp(app: INestApplication) {
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const config = new DocumentBuilder().setTitle('Takt API').setVersion('0.0.0').build();
  // The global prefix is not applied to Swagger routes, so it is part of the path here.
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
}
