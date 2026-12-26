import type { BacklogRank } from '../../domain/backlog-rank.js';
import type { EpicRef, Issue } from '../../domain/issue.js';
import type { IssueRef } from '../../domain/issue-ref.js';

/** The number and the current title of an issue. */
export interface IssueNumberAndTitle {
  id: string;
  number: number;
  title: string;
}

/** What the history keeps of an epic: the number builds its key. */
export interface EpicSummary {
  id: string;
  number: number;
  title: string;
}

/** An assignment that `releaseAssignees` cleared. */
export interface ReleasedAssignment {
  issueId: string;
  projectId: string;
  /** The user who was the assignee before. */
  assigneeId: string;
  sprintId: string | null;
}

/** A block whose link to the deleted issue `clearBlockingLinks` dropped. */
export interface ClearedBlockingLink {
  /** The issue that stays blocked. */
  issueId: string;
  /** The reason of its block, which stays as it was. */
  reason: string;
}

/** Storage of issues. */
export abstract class IssueRepository {
  /** Saves a new issue. */
  abstract add(issue: Issue): Promise<void>;

  /** @returns the greatest rank of the project, or `null` when the project has no issues */
  abstract lastBacklogRank(projectId: string): Promise<BacklogRank | null>;

  /**
   * Deleted issues count, because their ranks stay taken.
   * @returns the least rank of the project, or `null` when the project has no issues
   */
  abstract firstBacklogRank(projectId: string): Promise<BacklogRank | null>;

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

  /** Saves the rank and the sprint of an existing issue. `save` does not write the sprint. */
  abstract updatePlacement(issue: Issue): Promise<void>;

  /**
   * Finds an issue of the project by key number or UUID and locks its row until the end of the
   * transaction. The saved changes are then made on the freshest state.
   * @returns the issue, or `null` when the project has none with this reference
   */
  abstract findByRefForUpdate(projectId: string, ref: IssueRef): Promise<Issue | null>;

  /**
   * Finds an issue of the project and takes a shared lock on its row, so that it cannot change
   * its type while another issue is being linked to it.
   * @returns the type of the issue, or `null` when the project has no issue with this id
   */
  abstract findEpicForShare(projectId: string, epicId: string): Promise<EpicRef | null>;

  /**
   * Finds an issue of the project and takes a shared lock on its row, so that it cannot be
   * deleted while a block links to it.
   * @returns the issue, or `null` when the project has no issue with this id
   */
  abstract findBlockingIssueForShare(
    projectId: string,
    issueId: string,
  ): Promise<EpicSummary | null>;

  /**
   * Takes a shared lock on the row of an issue that is not deleted, so that the issue cannot be
   * deleted or reassigned until the end of the transaction. It waits for a running deletion.
   * @returns the assignee of the issue, or `null` when there is no such issue
   */
  abstract findAssigneeForShare(
    projectId: string,
    issueId: string,
  ): Promise<{ assigneeId: string | null } | null>;

  /** @returns id, number and title of those of the given issues that belong to the project */
  abstract findEpicSummaries(projectId: string, ids: readonly string[]): Promise<EpicSummary[]>;

  /** @returns the issues of the organization among `ids` that are not deleted, in no order */
  abstract findRefs(organizationId: string, ids: readonly string[]): Promise<IssueNumberAndTitle[]>;

  /** @returns the id of the issue of the project with this reference, or `null` when there is none */
  abstract findIdByRef(projectId: string, ref: IssueRef): Promise<string | null>;

  /** @returns whether any issue has this one as its epic */
  abstract hasChildren(issueId: string): Promise<boolean>;

  /**
   * Saves the fields of an issue that changed since the repository loaded it, and replaces its
   * labels when they changed. Fields that did not change are not written, so a parallel change
   * of another field is kept.
   */
  abstract save(issue: Issue): Promise<void>;

  /**
   * Takes the epic off the issues that are not deleted and have this epic.
   * @returns the ids of the changed issues, ordered by id
   */
  abstract detachChildren(epicId: string): Promise<string[]>;

  /**
   * Locks the rows `FOR UPDATE`, so a change of an estimate that runs alongside the start of the
   * sprint either lands in the snapshot or waits and is written to the scope history.
   * @returns the issues of the sprint that are not deleted, in rank order, with their estimates
   * and whether their status is done
   */
  abstract listSprintIssues(
    projectId: string,
    sprintId: string,
  ): Promise<{ issueId: string; storyPoints: number | null; done: boolean }[]>;

  /**
   * Drops the link of the issues that are not deleted and are blocked by this issue. Their flag
   * and reason stay.
   * @returns the changed blocks, ordered by issue id
   */
  abstract clearBlockingLinks(issueId: string): Promise<ClearedBlockingLink[]>;

  /**
   * Clears the assignee of the issues of an organization that are assigned to one of the users.
   * @param projectId when given, only issues of this project are changed
   * @returns the cleared assignments, ordered by issue id
   */
  abstract releaseAssignees(
    organizationId: string,
    projectId: string | null,
    userIds: readonly string[],
  ): Promise<ReleasedAssignment[]>;
}
