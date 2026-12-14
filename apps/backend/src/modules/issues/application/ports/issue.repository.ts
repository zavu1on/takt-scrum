import type { BacklogRank } from '../../domain/backlog-rank.js';
import type { Issue } from '../../domain/issue.js';

/** Storage of issues. */
export abstract class IssueRepository {
  /** Saves a new issue. */
  abstract add(issue: Issue): Promise<void>;

  /** @returns the greatest rank of the project, or `null` when the project has no issues */
  abstract lastBacklogRank(projectId: string): Promise<BacklogRank | null>;

  /**
   * Takes the lock that puts creations and moves of the project in a queue until the end of the
   * transaction. It does nothing when the project has no issues yet.
   */
  abstract lockBacklog(projectId: string): Promise<void>;

  /** @returns the issue of the project, or `null` when there is none with this id */
  abstract findInProject(projectId: string, issueId: string): Promise<Issue | null>;

  /**
   * @param after only ranks greater than this one count; `null` counts all ranks
   * @param excludingIssueId an issue that is skipped, because it is the one being moved
   * @returns the least rank of the project that is greater than `after`, or `null` when there is none
   */
  abstract nextBacklogRank(
    projectId: string,
    after: BacklogRank | null,
    excludingIssueId: string,
  ): Promise<BacklogRank | null>;

  /** Saves the new rank of an existing issue. */
  abstract updateRank(issue: Issue): Promise<void>;
}
