import { type RetroAuthor, RetroAuthors } from '../application/ports/retro-authors.js';

/** Fake of the user directory. A deleted account is a user that was never added. */
export class InMemoryRetroAuthors extends RetroAuthors {
  private readonly authors: RetroAuthor[] = [];

  private readonly active = new Set<string>();

  add(author: RetroAuthor, { isActiveMember = true } = {}): void {
    this.authors.push(author);
    if (isActiveMember) this.active.add(author.userId);
  }

  findByIds(ids: readonly string[]): Promise<RetroAuthor[]> {
    return Promise.resolve(this.authors.filter((author) => ids.includes(author.userId)));
  }

  activeMembersAmong(_organizationId: string, userIds: readonly string[]): Promise<string[]> {
    return Promise.resolve(userIds.filter((id) => this.active.has(id)));
  }
}
