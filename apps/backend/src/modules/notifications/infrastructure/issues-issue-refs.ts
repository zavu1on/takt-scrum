import { Injectable } from '@nestjs/common';
import { FindIssueRefsUseCase } from '../../issues/application/use-cases/find-issue-refs.use-case.js';
import { type IssueRef, IssueRefs } from '../application/ports/issue-refs.js';

/** The issue references port on the use case of the issues context. */
@Injectable()
export class IssuesIssueRefs extends IssueRefs {
  constructor(private readonly find: FindIssueRefsUseCase) {
    super();
  }

  findByIds(organizationId: string, ids: readonly string[]): Promise<IssueRef[]> {
    return this.find.execute({ organizationId, issueIds: ids });
  }
}
