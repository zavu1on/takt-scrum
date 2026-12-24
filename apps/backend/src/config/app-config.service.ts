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
  get smtpHost() {
    return this.config.get('SMTP_HOST', { infer: true });
  }
  get smtpPort() {
    return this.config.get('SMTP_PORT', { infer: true });
  }
  get smtpSecure() {
    return this.config.get('SMTP_SECURE', { infer: true });
  }
  get smtpUser() {
    return this.config.get('SMTP_USER', { infer: true });
  }
  get smtpPass() {
    return this.config.get('SMTP_PASS', { infer: true });
  }
  get mailFrom() {
    return this.config.get('MAIL_FROM', { infer: true });
  }
  get e2eClock() {
    return this.config.get('E2E_CLOCK', { infer: true });
  }
  get s3Endpoint() {
    return this.config.get('S3_ENDPOINT', { infer: true });
  }
  get s3Region() {
    return this.config.get('S3_REGION', { infer: true });
  }
  get s3AccessKeyId() {
    return this.config.get('S3_ACCESS_KEY_ID', { infer: true });
  }
  get s3SecretAccessKey() {
    return this.config.get('S3_SECRET_ACCESS_KEY', { infer: true });
  }
  get s3Bucket() {
    return this.config.get('S3_BUCKET', { infer: true });
  }
  /** GitHub OAuth keys, or `null` when GitHub sign-in is off. The env schema guarantees both or none. */
  get github(): { clientId: string; clientSecret: string } | null {
    const clientId = this.config.get('GITHUB_CLIENT_ID', { infer: true });
    const clientSecret = this.config.get('GITHUB_CLIENT_SECRET', { infer: true });
    return clientId === undefined || clientSecret === undefined ? null : { clientId, clientSecret };
  }
}
