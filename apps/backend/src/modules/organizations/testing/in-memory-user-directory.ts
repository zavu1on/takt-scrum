import { type DirectoryUser, UserDirectory } from '../application/ports/user-directory.js';

/** Fake of the user directory port for unit tests. */
export class InMemoryUserDirectory extends UserDirectory {
  private readonly users: DirectoryUser[] = [];

  /** Adds a user. Only the fields that matter to a test need values. */
  add(user: Partial<DirectoryUser> & { id: string }): DirectoryUser {
    const full: DirectoryUser = {
      name: 'Anna',
      email: `${user.id}@example.com`,
      avatarUrl: null,
      locale: 'ru',
      timezone: 'Europe/Moscow',
      emailVerified: true,
      ...user,
    };
    this.users.push(full);
    return full;
  }

  findByIds(ids: readonly string[]): Promise<DirectoryUser[]> {
    return Promise.resolve(this.users.filter((user) => ids.includes(user.id)));
  }

  findByEmail(email: string): Promise<DirectoryUser | null> {
    const wanted = email.trim().toLowerCase();
    return Promise.resolve(this.users.find((user) => user.email.toLowerCase() === wanted) ?? null);
  }
}
