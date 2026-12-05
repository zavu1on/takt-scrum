import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env.js';

/** Typed access to validated env, so call sites never use string keys. */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get nodeEnv() {
    return this.config.get('NODE_ENV', { infer: true });
  }
  get port() {
    return this.config.get('PORT', { infer: true });
  }
  get databaseUrl() {
    return this.config.get('DATABASE_URL', { infer: true });
  }
  get logLevel() {
    return this.config.get('LOG_LEVEL', { infer: true });
  }
  get throttleTtlMs() {
    return this.config.get('THROTTLE_TTL_MS', { infer: true });
  }
  get throttleLimit() {
    return this.config.get('THROTTLE_LIMIT', { infer: true });
  }
  get betterAuthSecret() {
    return this.config.get('BETTER_AUTH_SECRET', { infer: true });
  }
  get betterAuthUrl() {
    return this.config.get('BETTER_AUTH_URL', { infer: true });
  }
  get authRateLimitMax() {
    return this.config.get('AUTH_RATE_LIMIT_MAX', { infer: true });
  }
}
