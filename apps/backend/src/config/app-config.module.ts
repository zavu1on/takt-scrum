import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfig } from './app-config.service.js';
import { envSchema } from './env.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Missing files are skipped, so tests and production can rely on real env vars only.
      envFilePath: `.env.${process.env.NODE_ENV ?? 'development'}`,
      validationSchema: envSchema,
    }),
  ],
  providers: [AppConfig],
  exports: [AppConfig],
})
export class AppConfigModule {}
