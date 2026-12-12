import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly transactions = new AsyncLocalStorage<Prisma.TransactionClient>();

  /** Prisma returns a proxy from its constructor, and a getter on the prototype would see the raw target. */
  private readonly root: Prisma.TransactionClient;

  constructor(config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
    this.root = this;
  }

  /** The client of the active `UnitOfWork` transaction, or this client outside of one. */
  get db(): Prisma.TransactionClient {
    return this.transactions.getStore() ?? this.root;
  }

  /**
   * Runs `work` in an interactive transaction and makes `db` return its client inside `work`.
   * Inside an open transaction `work` joins it.
   */
  atomically<T>(work: () => Promise<T>): Promise<T> {
    if (this.transactions.getStore() !== undefined) return work();
    return this.$transaction((tx) => this.transactions.run(tx, work));
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
