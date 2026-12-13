import { UnitOfWork } from '../application/ports/unit-of-work.js';

/** Runs the work at once. In memory there is nothing to roll back. */
export class ImmediateUnitOfWork extends UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}
