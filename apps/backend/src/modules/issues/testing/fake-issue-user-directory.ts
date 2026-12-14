import { type IssueUser, IssueUserDirectory } from '../application/ports/issue-user-directory.js';

/** Fake of the user directory port for unit tests. A user that is not added counts as deleted. */
export class FakeIssueUserDirectory extends IssueUserDirectory {
  private readonly users = new Map<string, IssueUser>();

  add(user: IssueUser): void {
    this.users.set(user.userId, user);
  }

  findByIds(ids: readonly string[]): Promise<IssueUser[]> {
    return Promise.resolve(ids.flatMap((id) => this.users.get(id) ?? []));
  }
}
