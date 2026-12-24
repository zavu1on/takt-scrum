import { ProjectLock } from '../application/ports/project-lock.js';

/** Fake of the project lock port. It only writes the lock into a log of calls. */
export class FakeProjectLock extends ProjectLock {
  constructor(private readonly calls: string[] = []) {
    super();
  }

  holdShared(): Promise<void> {
    this.calls.push('lockProject');
    return Promise.resolve();
  }
}
