import { type BacklogIssueView, BacklogQuery } from '../application/ports/backlog.query.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';

/** Fake of the backlog read model over the issues of an in-memory repository. */
export class InMemoryBacklogQuery extends BacklogQuery {
  constructor(private readonly issues: InMemoryIssueRepository) {
    super();
  }

  backlogIssues(projectId: string): Promise<BacklogIssueView[]> {
    return Promise.resolve(
      this.issues.inProject(projectId).map((issue) => ({
        id: issue.id,
        number: issue.number,
        type: issue.type,
        title: issue.title.value,
        status: issue.status,
        priority: issue.priority,
        storyPoints: issue.storyPoints?.value ?? null,
      })),
    );
  }
}
