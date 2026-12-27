import { Injectable } from '@nestjs/common';
import { ListIssuesMovedByUserUseCase } from '../../issues/application/use-cases/list-issues-moved-by-user.use-case.js';
import {
  type MovedIssue,
  MovedIssues,
  type MovedIssuesCriteria,
} from '../application/ports/moved-issues.js';

/** Reads the moved issues through the issues context. */
@Injectable()
export class IssuesMovedIssues extends MovedIssues {
  constructor(private readonly listMoved: ListIssuesMovedByUserUseCase) {
    super();
  }

  movedOn({ userId, ...criteria }: MovedIssuesCriteria): Promise<MovedIssue[]> {
    return this.listMoved.execute({ ...criteria, actorUserId: userId });
  }
}
