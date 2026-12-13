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

  /** Issues of the project in rank order, then number order. */
  inProject(projectId: string): Issue[] {
    return this.stored
      .filter((issue) => issue.projectId === projectId)
      .toSorted((a, b) => a.rank.compareTo(b.rank) || a.number - b.number);
  }
}
