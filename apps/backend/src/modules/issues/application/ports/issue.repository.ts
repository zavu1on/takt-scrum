import type { BacklogRank } from '../../domain/backlog-rank.js';
import type { Issue } from '../../domain/issue.js';

/** Storage of issues. */
export abstract class IssueRepository {
  /** Saves a new issue. */
  abstract add(issue: Issue): Promise<void>;

  /** @returns the greatest rank of the project, or `null` when the project has no issues */
  abstract lastBacklogRank(projectId: string): Promise<BacklogRank | null>;
}
