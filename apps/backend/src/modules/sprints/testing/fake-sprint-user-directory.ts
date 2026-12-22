import {
  type SprintUser,
  SprintUserDirectory,
} from '../application/ports/sprint-user-directory.js';

/** Fake of the user directory port for unit tests. A user that is not added counts as deleted. */
export class FakeSprintUserDirectory extends SprintUserDirectory {
  private readonly users = new Map<string, SprintUser>();

  add(user: SprintUser): void {
    this.users.set(user.userId, user);
  }

  findByIds(ids: readonly string[]): Promise<SprintUser[]> {
    return Promise.resolve(ids.flatMap((id) => this.users.get(id) ?? []));
  }
}
