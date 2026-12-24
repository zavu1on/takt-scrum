import { Injectable } from '@nestjs/common';
import { IssuePriorities } from '../../domain/issue-enums.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { type MyIssueView, MyIssuesQuery } from '../ports/my-issues.query.js';
import { VisibleProjects } from '../ports/visible-projects.js';

export interface ListMyIssuesCommand {
  organizationId: string;
  membershipId: string;
  userId: string;
}

/** An open issue of the user with its project and, if it is in one, its active sprint. */
export interface MyIssue extends MyIssueView {
  projectKey: string;
  activeSprint: { number: number; name: string } | null;
}

const PRIORITY_ORDER: Record<IssuePriorities, number> = {
  [IssuePriorities.Urgent]: 0,
  [IssuePriorities.High]: 1,
  [IssuePriorities.Medium]: 2,
  [IssuePriorities.Low]: 3,
};

/**
 * Orders "My issues": the issues of active sprints come first, then by priority, then the latest
 * changed. The id makes the order stable.
 */
function byImportance(a: MyIssue, b: MyIssue): number {
  return (
    Number(a.activeSprint === null) - Number(b.activeSprint === null) ||
    PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
    b.updatedAt.getTime() - a.updatedAt.getTime() ||
    a.id.localeCompare(b.id)
  );
}

/** Reads the open issues assigned to the user for the organization home. Takes no locks. */
@Injectable()
export class ListMyIssuesUseCase {
  constructor(
    private readonly issues: MyIssuesQuery,
    private readonly projects: VisibleProjects,
    private readonly sprints: BacklogSprints,
  ) {}

  async execute(command: ListMyIssuesCommand): Promise<MyIssue[]> {
    const projects = await this.projects.listFor(command.organizationId, command.membershipId);
    const projectIds = projects.map((project) => project.id);
    const keys = new Map(projects.map((project) => [project.id, project.key]));
    const [views, active] = await Promise.all([
      this.issues.openAssignedTo(command.organizationId, projectIds, command.userId),
      this.sprints.activeSprints(projectIds),
    ]);
    const sprints = new Map(active.map(({ id, number, name }) => [id, { number, name }]));
    const mine = views.map((view) => ({
      ...view,
      projectKey: keys.get(view.projectId)!,
      activeSprint: (view.sprintId === null ? undefined : sprints.get(view.sprintId)) ?? null,
    }));
    return mine.toSorted(byImportance);
  }
}
