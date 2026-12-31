import type { INestApplication, ModuleMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PARAMS_PROVIDER_TOKEN } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { APP_OPTIONS } from '../src/app-options.js';
import { AppModule } from '../src/app.module.js';
import { httpLoggerParams } from '../src/common/http-logging.js';
import { AppConfig } from '../src/config/app-config.service.js';
import type { Env } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';
import { JobScheduler } from '../src/jobs/job-scheduler.js';
import { ManualJobScheduler } from '../src/jobs/testing/manual-job-scheduler.js';
import { MailQueue } from '../src/mail/application/ports/mail-queue.js';
import { PulseRecalculationQueue } from '../src/modules/pulse/application/ports/pulse-recalculation-queue.js';
import { RecordingPulseRecalculationQueue } from '../src/modules/pulse/testing/recording-pulse-recalculation-queue.js';
import { ObjectStorage } from '../src/storage/application/ports/object-storage.js';
import { InMemoryObjectStorage } from '../src/storage/testing/in-memory-object-storage.js';
import { RecordingMailQueue } from '../src/mail/testing/recording-mail-queue.js';

export interface TestAppOptions {
  /** Overrides `AppConfig.nodeEnv` only. The process environment is not changed. */
  nodeEnv?: Env['NODE_ENV'];
  /** `false` turns GitHub sign-in off by overriding `AppConfig.github` only. */
  github?: false;
  /** Overrides `AppConfig.e2eClock` only: lets a request set the server time. */
  e2eClock?: boolean;
  /** Overrides `AppConfig.throttleLimit` only: the global limit of requests per route and IP. */
  throttleLimit?: number;
  /** Stream that receives the log at the `info` level. Without it the log stays silent. */
  logs?: DestinationStream;
  /** Extra modules, for example probe controllers. */
  imports?: ModuleMetadata['imports'];
}

export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  // Tests read mails and recalculations from the recording queues and run scheduled jobs by hand,
  // so pg-boss does not start.
  const builder = Test.createTestingModule({ imports: [AppModule, ...(options.imports ?? [])] })
    .overrideProvider(MailQueue)
    .useValue(new RecordingMailQueue())
    .overrideProvider(PulseRecalculationQueue)
    .useValue(new RecordingPulseRecalculationQueue())
    .overrideProvider(JobScheduler)
    .useValue(new ManualJobScheduler())
    // A real S3 server is needed only by the S3 adapter test.
    .overrideProvider(ObjectStorage)
    .useValue(new InMemoryObjectStorage());
  // The env is validated once at import time, so the process env cannot be changed per app.
  class TestAppConfig extends AppConfig {
    override get nodeEnv() {
      return options.nodeEnv ?? super.nodeEnv;
    }
    override get github() {
      return options.github === false ? null : super.github;
    }
    override get e2eClock() {
      return options.e2eClock ?? super.e2eClock;
    }
    override get throttleLimit() {
      return options.throttleLimit ?? super.throttleLimit;
    }
    override get logLevel() {
      return options.logs === undefined ? super.logLevel : 'info';
    }
  }
  builder.overrideProvider(AppConfig).useFactory({
    factory: (config: ConfigService<Env, true>) => new TestAppConfig(config),
    inject: [ConfigService],
  });
  if (options.logs !== undefined) {
    builder.overrideProvider(PARAMS_PROVIDER_TOKEN).useFactory({
      factory: (config: AppConfig) => httpLoggerParams(config, options.logs),
      inject: [AppConfig],
    });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication(APP_OPTIONS);
  configureApp(app);
  await app.init();
  return app;
}
