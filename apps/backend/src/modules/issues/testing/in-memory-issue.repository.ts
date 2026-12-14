import { IssueRepository } from '../application/ports/issue.repository.js';
import type { BacklogRank } from '../domain/backlog-rank.js';
import type { Issue } from '../domain/issue.js';

/** Fake of the repository port for unit tests. */
export class InMemoryIssueRepository extends IssueRepository {
  private readonly stored: Issue[] = [];

  add(issue: Issue): Promise<void> {
    this.stored.push(issue);
    return Promise.resolve();
  }

  lastBacklogRank(projectId: string): Promise<BacklogRank | null> {
    const ranks = this.inProject(projectId).map((issue) => issue.rank);
    ranks.sort((a, b) => a.compareTo(b));
    return Promise.resolve(ranks.at(-1) ?? null);
  }

  lockBacklog(): Promise<void> {
    return Promise.resolve();
  }

  findInProject(projectId: string, issueId: string): Promise<Issue | null> {
    const issue = this.stored.find((i) => i.projectId === projectId && i.id === issueId);
    return Promise.resolve(issue ?? null);
  }

  nextBacklogRank(
    projectId: string,
    after: BacklogRank | null,
    excludingIssueId: string,
  ): Promise<BacklogRank | null> {
    const next = this.inProject(projectId).find(
      (issue) =>
        issue.id !== excludingIssueId && (after === null || issue.rank.compareTo(after) > 0),
    );
    return Promise.resolve(next?.rank ?? null);
  }

  /** Issues are stored by reference, so the moved issue is already saved. */
  updateRank(): Promise<void> {
    return Promise.resolve();
  }

  /** Issues of the project in rank order, then number order. */
  inProject(projectId: string): Issue[] {
    return this.stored
      .filter((issue) => issue.projectId === projectId)
      .toSorted((a, b) => a.rank.compareTo(b.rank) || a.number - b.number);
  }
}
