import { Injectable } from '@nestjs/common';
import { type IssueNumberAndTitle, IssueRepository } from '../ports/issue.repository.js';

export interface FindIssueRefsCommand {
  organizationId: string;
  issueIds: readonly string[];
}

/**
 * Names issues for another context. It checks no rights, so the caller passes only ids of issues
 * the user can see. Deleted issues are left out.
 */
@Injectable()
export class FindIssueRefsUseCase {
  constructor(private readonly issues: IssueRepository) {}

  execute(command: FindIssueRefsCommand): Promise<IssueNumberAndTitle[]> {
    return this.issues.findRefs(command.organizationId, command.issueIds);
  }
}
