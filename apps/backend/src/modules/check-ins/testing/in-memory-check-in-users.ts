import { type CheckInUser, CheckInUsers } from '../application/ports/check-in-users.js';

/** Fake users. A removed one is a deleted account. */
export class InMemoryCheckInUsers extends CheckInUsers {
  private readonly users = new Map<string, CheckInUser>();

  add(user: CheckInUser): void {
    this.users.set(user.userId, user);
  }

  remove(userId: string): void {
    this.users.delete(userId);
  }

  async findByIds(ids: readonly string[]): Promise<CheckInUser[]> {
    return ids.flatMap((id) => this.users.get(id) ?? []);
  }
}
