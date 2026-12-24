import { Injectable } from '@nestjs/common';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueDetailQuery, type IssueDetailView } from '../ports/issue-detail.query.js';
import { BacklogSprints, type SprintSummaryView } from '../ports/backlog-sprints.js';
import { type IssueUser, IssueUserDirectory } from '../ports/issue-user-directory.js';

export interface GetIssueCommand {
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
}

/** The issue card with the users that the directory still knows. */
export interface IssueCard {
  issue: IssueDetailView;
  /** `null` when the author deleted the account. */
  reporter: IssueUser | null;
  assignee: IssueUser | null;
  /** The sprint the issue lies in, or `null` when it is in the backlog. */
  sprint: SprintSummaryView | null;
}

/** Reads one issue of a project. */
@Injectable()
export class GetIssueUseCase {
  constructor(
    private readonly detail: IssueDetailQuery,
    private readonly users: IssueUserDirectory,
    private readonly sprints: BacklogSprints,
  ) {}

  /** @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue */
  async execute(command: GetIssueCommand): Promise<IssueCard> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const issue = await this.detail.find(command.projectId, ref);
    if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');
    const ids = [issue.reporterId, ...(issue.assigneeId === null ? [] : [issue.assigneeId])];
    const found = await this.users.findByIds(ids);
    const byId = new Map(found.map((user) => [user.userId, user]));
    const sprint =
      issue.sprintId === null
        ? null
        : await this.sprints.findSprint(command.projectId, issue.sprintId);
    return {
      issue,
      reporter: byId.get(issue.reporterId) ?? null,
      assignee: issue.assigneeId === null ? null : (byId.get(issue.assigneeId) ?? null),
      sprint,
    };
  }
}
