import { ProjectLock } from '../application/ports/project-lock.js';

/** Fake of the project lock port. The in-memory adapters have no rows to lock. */
export class FakeProjectLock extends ProjectLock {
  holdShared(): Promise<void> {
    return Promise.resolve();
  }
}
