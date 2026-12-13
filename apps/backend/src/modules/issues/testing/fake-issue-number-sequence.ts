import { IssueNumberSequence } from '../application/ports/issue-number-sequence.js';

/** Fake of the number port: one counter per project. */
export class FakeIssueNumberSequence extends IssueNumberSequence {
  private readonly last = new Map<string, number>();

  next(_organizationId: string, projectId: string): Promise<number> {
    const number = (this.last.get(projectId) ?? 0) + 1;
    this.last.set(projectId, number);
    return Promise.resolve(number);
  }
}
