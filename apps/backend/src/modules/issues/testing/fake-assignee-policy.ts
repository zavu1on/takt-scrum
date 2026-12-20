import { AssigneePolicy } from '../application/ports/assignee-policy.js';

/** Fake of the assignee policy port. Only the users that a test allowed are eligible. */
export class FakeAssigneePolicy extends AssigneePolicy {
  private readonly eligible = new Set<string>();

  allow(userId: string): void {
    this.eligible.add(userId);
  }

  isEligible(_organizationId: string, _projectId: string, userId: string): Promise<boolean> {
    return Promise.resolve(this.eligible.has(userId));
  }
}
