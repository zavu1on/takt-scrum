import { Injectable } from '@nestjs/common';
import { isReadyForSprint } from '../../domain/definition-of-ready.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { BacklogQuery } from '../ports/backlog.query.js';
import {
  type BacklogSection,
  type BacklogSectionIssue,
  BacklogSectionKinds,
} from './backlog-section.js';

export interface GetBacklogCommand {
  projectId: string;
}

export interface Backlog {
  sections: BacklogSection[];
  /** The average velocity of the project, or `null` when no sprint is completed. */
  velocity: number | null;
  /** How many completed sprints the velocity covers. */
  velocitySprints: number;
}

/** Reads the backlog of a project: the open sprints (the active one first), then the backlog section. */
@Injectable()
export class GetBacklogUseCase {
  constructor(
    private readonly backlog: BacklogQuery,
    private readonly sprints: BacklogSprints,
  ) {}

  async execute(command: GetBacklogCommand): Promise<Backlog> {
    const [open, views, velocity] = await Promise.all([
      this.sprints.openSprints(command.projectId),
      this.backlog.backlogIssues(command.projectId),
      this.sprints.velocity(command.projectId),
    ]);
    const openIds = new Set(open.map((sprint) => sprint.id));
    const bySprint = new Map<string, BacklogSectionIssue[]>();
    const unplanned: BacklogSectionIssue[] = [];
    for (const { hasDescription, acceptanceCriteriaCount, sprintId, ...view } of views) {
      const issue = {
        ...view,
        ready: isReadyForSprint({
          type: view.type,
          storyPoints: view.storyPoints,
          hasDescription,
          acceptanceCriteriaCount,
        }),
      };
      if (sprintId === null) unplanned.push(issue);
      // Issues of completed sprints are not shown.
      else if (openIds.has(sprintId))
        bySprint.set(sprintId, [...(bySprint.get(sprintId) ?? []), issue]);
    }
    const sprintSections = open.map((sprint) => ({
      kind: BacklogSectionKinds.Sprint as const,
      sprint,
      issues: bySprint.get(sprint.id) ?? [],
    }));
    return {
      sections: [
        ...sprintSections,
        { kind: BacklogSectionKinds.Backlog as const, issues: unplanned },
      ],
      velocity: velocity.average,
      velocitySprints: velocity.sprintCount,
    };
  }
}
