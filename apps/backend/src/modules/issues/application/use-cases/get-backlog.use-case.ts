import { Injectable } from '@nestjs/common';
import { isReadyForSprint } from '../../domain/definition-of-ready.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { BacklogQuery } from '../ports/backlog.query.js';
import { type BacklogSection, BacklogSectionKinds } from './backlog-section.js';

export interface GetBacklogCommand {
  projectId: string;
}

/** Reads the backlog of a project: the planned sprints first, then the backlog section. */
@Injectable()
export class GetBacklogUseCase {
  constructor(
    private readonly backlog: BacklogQuery,
    private readonly sprints: BacklogSprints,
  ) {}

  async execute(command: GetBacklogCommand): Promise<BacklogSection[]> {
    const planned = await this.sprints.plannedSprints(command.projectId);
    const views = await this.backlog.backlogIssues(command.projectId);
    const issues = views.map(({ hasDescription, acceptanceCriteriaCount, ...view }) => ({
      ...view,
      ready: isReadyForSprint({
        type: view.type,
        storyPoints: view.storyPoints,
        hasDescription,
        acceptanceCriteriaCount,
      }),
    }));
    // Issues have no sprint yet, so the sprint sections stay empty.
    const sprintSections = planned.map((sprint) => ({
      kind: BacklogSectionKinds.Sprint as const,
      sprint,
      issues: [],
    }));
    return [...sprintSections, { kind: BacklogSectionKinds.Backlog as const, issues }];
  }
}
