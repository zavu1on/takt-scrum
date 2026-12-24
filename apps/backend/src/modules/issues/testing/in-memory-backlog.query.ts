import { type BacklogIssueView, BacklogQuery } from '../application/ports/backlog.query.js';
import type { IssueBlocker } from '../domain/issue-blocker.js';
import type { Issue } from '../domain/issue.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';

/** Builds the blocker of the read model; the blocking issue is looked up among `issues`. */
export function blockerView(issues: readonly Issue[], blocker: IssueBlocker | null) {
  if (blocker === null) return null;
  const blocking = issues.find((issue) => issue.id === blocker.blockingIssueId);
  return {
    reason: blocker.reason.value,
    blockingIssue:
      blocking === undefined
        ? null
        : { id: blocking.id, number: blocking.number, title: blocking.title.value },
  };
}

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
        blocker: blockerView(this.issues.inProject(projectId), issue.blocker),
        assigneeId: issue.assigneeId,
        epicId: issue.epicId,
        sprintId: issue.sprintId,
        labelIds: [...issue.labelIds.ids],
        hasDescription: issue.description !== null,
        acceptanceCriteriaCount: issue.acceptanceCriteria.items.length,
      })),
    );
  }
}
