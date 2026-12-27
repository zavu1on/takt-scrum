import {
  CheckInIssues,
  type LinkedIssueRef,
  type LinkedIssueRefsCriteria,
  type LinkedIssuesBlock,
  type LinkedIssuesProject,
} from '../application/ports/check-in-issues.js';
import { CheckInIssuesUnavailableError } from '../domain/check-ins.errors.js';

/** Fake of the issues port. A deleted issue is one that was not added, so it cannot be blocked. */
export class InMemoryCheckInIssues extends CheckInIssues {
  private readonly issues = new Map<string, LinkedIssueRef>();
  private readonly blocked: LinkedIssuesBlock[] = [];
  private readonly held: LinkedIssuesProject[] = [];

  remove(issueId: string): void {
    this.issues.delete(issueId);
  }

  blocks(): readonly LinkedIssuesBlock[] {
    return this.blocked;
  }

  holds(): readonly LinkedIssuesProject[] {
    return this.held;
  }

  hold(project: LinkedIssuesProject): Promise<void> {
    this.held.push(project);
    return Promise.resolve();
  }

  block(block: LinkedIssuesBlock): Promise<void> {
    const unavailable = block.issueIds.filter((id) => !this.issues.has(id));
    if (unavailable.length > 0) {
      return Promise.reject(new CheckInIssuesUnavailableError(unavailable));
    }
    this.blocked.push(block);
    return Promise.resolve();
  }

  add(issue: LinkedIssueRef): void {
    this.issues.set(issue.id, issue);
  }

  refs({ issueIds }: LinkedIssueRefsCriteria): Promise<LinkedIssueRef[]> {
    return Promise.resolve(issueIds.flatMap((id) => this.issues.get(id) ?? []));
  }
}
