import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { AppConfig } from '../config/app-config.service.js';

// 10 mail workers, 2 daily jobs, 2 Pulse workers and 3 connections to send jobs and to maintain
// the queues. A change that adds workers must raise this number.
const POOL_SIZE = 17;

/** Owns the single pg-boss instance of the application. Its tables are in the `pgboss` schema. */
@Injectable()
export class PgBossConnection implements OnApplicationShutdown {
  private readonly logger = new Logger(PgBossConnection.name);
  private instance: PgBoss | undefined;
  private starting: Promise<PgBoss> | undefined;

  constructor(private readonly config: AppConfig) {}

  /**
   * Starts pg-boss on the first call, so an application without queue users does not open a pool.
   * @returns the same promise on every call
   */
  started(): Promise<PgBoss> {
    this.starting ??= this.start();
    return this.starting;
  }

  async onApplicationShutdown(): Promise<void> {
    // A failed start is reported to the caller of `started`, here it only must not stop the shutdown.
    await this.starting?.catch(() => undefined);
    await this.instance?.stop({ graceful: true });
  }

  private async start(): Promise<PgBoss> {
    const boss = new PgBoss({ connectionString: this.config.databaseUrl, max: POOL_SIZE });
    boss.on('error', (error) => {
      this.logger.error(`pg-boss error: ${error.message}`);
    });
    this.instance = boss;
    await boss.start();
    return boss;
  }
}
