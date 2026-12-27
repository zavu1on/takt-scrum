import { UnitOfWork } from '../../../prisma/unit-of-work.js';
import type { InMemoryCheckInRepository } from './in-memory-check-in.repository.js';

/** Removes the check-ins that were added by work that failed, as a transaction would. */
export class RollingBackUnitOfWork extends UnitOfWork {
  constructor(private readonly checkIns: InMemoryCheckInRepository) {
    super();
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    const count = this.checkIns.all().length;
    try {
      return await work();
    } catch (error) {
      this.checkIns.truncate(count);
      throw error;
    }
  }

  afterCommit(_key: string, work: () => Promise<void>): Promise<void> {
    return work();
  }
}
