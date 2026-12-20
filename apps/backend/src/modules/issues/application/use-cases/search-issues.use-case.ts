import { Injectable } from '@nestjs/common';
import { type IssueSearchHit, IssueSearchQuery } from '../ports/issue-search.query.js';

export interface SearchIssuesCommand {
  organizationId: string;
  text: string;
  limit: number;
}

/** Finds issues of all projects of an organization by a part of the title or of the key. */
@Injectable()
export class SearchIssuesUseCase {
  constructor(private readonly query: IssueSearchQuery) {}

  execute({ organizationId, text, limit }: SearchIssuesCommand): Promise<IssueSearchHit[]> {
    return this.query.search(organizationId, text, limit);
  }
}
