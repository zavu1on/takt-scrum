import { Injectable } from '@nestjs/common';
import { BacklogSprints, type OpenSprintView } from '../ports/backlog-sprints.js';
import { type BoardIssueView, BoardQuery } from '../ports/board.query.js';
import { type IssueUser, IssueUserDirectory } from '../ports/issue-user-directory.js';

export interface GetBoardCommand {
  projectId: string;
}

/** A card of the board: the issue with the assignee that the directory still knows. */
export interface BoardCard extends Omit<BoardIssueView, 'assigneeId'> {
  /** `null` when the issue has no assignee or the assignee deleted the account. */
  assignee: IssueUser | null;
}

export interface Board {
  /** The active sprint, or `null` when the project has none. */
  sprint: OpenSprintView | null;
  issues: BoardCard[];
}

/** Reads the board of a project: its active sprint and the issues of that sprint. */
@Injectable()
export class GetBoardUseCase {
  constructor(
    private readonly board: BoardQuery,
    private readonly sprints: BacklogSprints,
    private readonly users: IssueUserDirectory,
  ) {}

  async execute(command: GetBoardCommand): Promise<Board> {
    const open = await this.sprints.openSprints(command.projectId);
    const sprint = open.find(({ status }) => status === 'active') ?? null;
    if (sprint === null) return { sprint: null, issues: [] };
    const views = await this.board.sprintIssues(command.projectId, sprint.id);
    const assigneeIds = [...new Set(views.flatMap((view) => view.assigneeId ?? []))];
    const found = await this.users.findByIds(assigneeIds);
    const byId = new Map(found.map((user) => [user.userId, user]));
    return {
      sprint,
      issues: views.map(({ assigneeId, ...view }) => ({
        ...view,
        assignee: assigneeId === null ? null : (byId.get(assigneeId) ?? null),
      })),
    };
  }
}
