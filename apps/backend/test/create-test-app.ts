import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { APP_OPTIONS } from '../src/app-options.js';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.service.js';
import type { Env } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';

export interface TestAppOptions {
  /** Overrides `AppConfig.nodeEnv` only. The process environment is not changed. */
  nodeEnv?: Env['NODE_ENV'];
}

export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  const { nodeEnv } = options;
  const builder = Test.createTestingModule({ imports: [AppModule] });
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
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication(APP_OPTIONS);
  configureApp(app);
  await app.init();
  return app;
}
