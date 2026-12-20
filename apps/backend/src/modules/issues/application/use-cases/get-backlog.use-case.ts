import { Injectable } from '@nestjs/common';
import { isReadyForSprint } from '../../domain/definition-of-ready.js';
import { BacklogQuery } from '../ports/backlog.query.js';
import { type BacklogSection, BacklogSectionKinds } from './backlog-section.js';

export interface GetBacklogCommand {
  projectId: string;
}

/** Reads the backlog of a project as a list of sections. */
@Injectable()
export class GetBacklogUseCase {
  constructor(private readonly backlog: BacklogQuery) {}

  async execute(command: GetBacklogCommand): Promise<BacklogSection[]> {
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
    return [{ kind: BacklogSectionKinds.Backlog, issues }];
  }
}
