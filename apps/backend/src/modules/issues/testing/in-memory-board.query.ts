import { type BoardIssueView, BoardQuery } from '../application/ports/board.query.js';
import { blockerView } from './in-memory-backlog.query.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';
import type { InMemoryLabelRepository } from './in-memory-label.repository.js';

/** Fake of the board read model over the issues and labels of the in-memory repositories. */
export class InMemoryBoardQuery extends BoardQuery {
  constructor(
    private readonly issues: InMemoryIssueRepository,
    private readonly labels: InMemoryLabelRepository,
  ) {
    super();
  }

  async sprintIssues(projectId: string, sprintId: string): Promise<BoardIssueView[]> {
    const inProject = this.issues.inProject(projectId);
    const labels = await this.labels.listInProject(projectId);
    return inProject
      .filter((issue) => issue.sprintId === sprintId)
      .map((issue) => ({
        id: issue.id,
        number: issue.number,
        type: issue.type,
        title: issue.title.value,
        status: issue.status,
        priority: issue.priority,
        storyPoints: issue.storyPoints?.value ?? null,
        blocker: blockerView(inProject, issue.blocker),
        assigneeId: issue.assigneeId,
        epicId: issue.epicId,
        statusChangedAt: issue.statusChangedAt,
        labels: labels
          .filter((label) => issue.labelIds.ids.includes(label.id))
          .map((label) => ({ id: label.id, name: label.name.value, color: label.color })),
      }));
  }
}
