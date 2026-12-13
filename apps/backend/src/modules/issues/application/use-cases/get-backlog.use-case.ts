import { Injectable } from '@nestjs/common';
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
    const issues = await this.backlog.backlogIssues(command.projectId);
    return [{ kind: BacklogSectionKinds.Backlog, issues }];
  }
}
