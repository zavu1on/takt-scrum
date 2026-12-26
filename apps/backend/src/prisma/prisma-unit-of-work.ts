import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { UnitOfWork } from './unit-of-work.js';

/** `UnitOfWork` on an interactive Prisma transaction. The transaction client lives in `PrismaService.db`. */
@Injectable()
export class PrismaUnitOfWork extends UnitOfWork {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  override run<T>(work: () => Promise<T>): Promise<T> {
    return this.prisma.atomically(work);
  }

  override afterCommit(key: string, work: () => Promise<void>): Promise<void> {
    return this.prisma.afterCommit(key, work);
  }
}
