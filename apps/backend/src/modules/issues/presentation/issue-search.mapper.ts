import type { IssueSearchResponse } from '@takt/contracts';
import type { IssueSearchHit } from '../application/ports/issue-search.query.js';

export const toIssueSearchResponse = (hits: IssueSearchHit[]): IssueSearchResponse =>
  hits.map((hit) => ({
    id: hit.id,
    key: `${hit.projectKey}-${hit.number}`,
    type: hit.type,
    title: hit.title,
    project: { key: hit.projectKey, name: hit.projectName },
  }));
