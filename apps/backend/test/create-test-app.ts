import type { INestApplication, ModuleMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { APP_OPTIONS } from '../src/app-options.js';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.service.js';
import type { Env } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';
import { MailQueue } from '../src/mail/application/ports/mail-queue.js';
import { ObjectStorage } from '../src/storage/application/ports/object-storage.js';
import { InMemoryObjectStorage } from '../src/storage/testing/in-memory-object-storage.js';
import { RecordingMailQueue } from '../src/mail/testing/recording-mail-queue.js';

export interface TestAppOptions {
  /** Overrides `AppConfig.nodeEnv` only. The process environment is not changed. */
  nodeEnv?: Env['NODE_ENV'];
  /** `false` turns GitHub sign-in off by overriding `AppConfig.github` only. */
  github?: false;
  /** Extra modules, for example probe controllers. */
  imports?: ModuleMetadata['imports'];
}

export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  const { nodeEnv } = options;
  // Tests read mails from the recording queue, so pg-boss does not start.
  const builder = Test.createTestingModule({ imports: [AppModule, ...(options.imports ?? [])] })
    .overrideProvider(MailQueue)
    .useValue(new RecordingMailQueue())
    // A real S3 server is needed only by the S3 adapter test.
    .overrideProvider(ObjectStorage)
    .useValue(new InMemoryObjectStorage());
  if (nodeEnv !== undefined) {
    // The env is validated once at import time, so the process env cannot be changed per app.
    class AppConfigWithNodeEnv extends AppConfig {
      override get nodeEnv() {
        return nodeEnv!;
      }
    }
    builder.overrideProvider(AppConfig).useFactory({
      factory: (config: ConfigService<Env, true>) => new AppConfigWithNodeEnv(config),
      inject: [ConfigService],
    });
  }
  if (options.github === false) {
    class AppConfigWithoutGithub extends AppConfig {
      override get github() {
        return null;
      }
    }
    builder.overrideProvider(AppConfig).useFactory({
      factory: (config: ConfigService<Env, true>) => new AppConfigWithoutGithub(config),
      inject: [ConfigService],
    });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication(APP_OPTIONS);
  configureApp(app);
  await app.init();
  return app;
}
