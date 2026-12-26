import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

/** An open transaction and the work that waits for its commit. */
interface ActiveTransaction {
  client: Prisma.TransactionClient;
  afterCommit: Map<string, () => Promise<void>>;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly transactions = new AsyncLocalStorage<ActiveTransaction>();

  private readonly logger = new Logger(PrismaService.name);

  /** Prisma returns a proxy from its constructor, and a getter on the prototype would see the raw target. */
  private readonly root: Prisma.TransactionClient;

  constructor(config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
    this.root = this;
  }

  /** The client of the active `UnitOfWork` transaction, or this client outside of one. */
  get db(): Prisma.TransactionClient {
    return this.transactions.getStore()?.client ?? this.root;
  }

  /**
   * Runs `work` in an interactive transaction and makes `db` return its client inside `work`.
   * Inside an open transaction `work` joins it. The work of `afterCommit` runs after the commit
   * of the outermost transaction.
   */
  async atomically<T>(work: () => Promise<T>): Promise<T> {
    if (this.transactions.getStore() !== undefined) return work();
    const pending: ActiveTransaction['afterCommit'] = new Map();
    const result = await this.$transaction((client) =>
      this.transactions.run({ client, afterCommit: pending }, work),
    );
    for (const [key, deferred] of pending) await this.runCommitted(key, deferred);
    return result;
  }

  /**
   * Runs `work` once the outermost open transaction is committed, or at once when none is open.
   * A second work with the same key in one transaction is dropped. An error of `work` is logged
   * and not thrown.
   */
  afterCommit(key: string, work: () => Promise<void>): Promise<void> {
    const pending = this.transactions.getStore()?.afterCommit;
    if (pending === undefined) return this.runCommitted(key, work);
    if (!pending.has(key)) pending.set(key, work);
    return Promise.resolve();
  }

  /** The action is already saved, so a failed follow-up must not turn it into an error. */
  private async runCommitted(key: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.error(
        `Work after commit failed: ${key}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
