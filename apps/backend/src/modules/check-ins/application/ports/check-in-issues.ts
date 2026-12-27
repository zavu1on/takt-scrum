/** An issue that a check-in names, with its current title. */
export interface LinkedIssueRef {
  id: string;
  key: string;
  title: string;
}

export interface LinkedIssueRefsCriteria {
  organizationId: string;
  projectKey: string;
  issueIds: readonly string[];
}

export interface LinkedIssuesProject {
  organizationId: string;
  projectId: string;
}

export interface LinkedIssuesBlock extends LinkedIssuesProject {
  sprintId: string;
  issueIds: readonly string[];
  /** The author of the check-in, who is the author of the block too. */
  actorUserId: string;
  reason: string;
}

/** Issues of the issues context that check-ins name as blocked. */
export abstract class CheckInIssues {
  /**
   * Takes the locks on the project and its backlog until the end of the active `UnitOfWork`. It
   * comes before every other read and write of a check-in with issues.
   */
  abstract hold(project: LinkedIssuesProject): Promise<void>;

  /**
   * Blocks the free issues with the reason; a blocked issue keeps its block.
   * @throws CheckInIssuesUnavailableError when some of them are not open issues of the sprint; then
   *   none of them is blocked
   */
  abstract block(block: LinkedIssuesBlock): Promise<void>;

  /** @returns the issues that are not deleted, in the order of `issueIds` */
  abstract refs(criteria: LinkedIssueRefsCriteria): Promise<LinkedIssueRef[]>;
}
