import {
  type IssueDetailLabelView,
  type IssueDetailView,
  IssueDetailQuery,
} from '../application/ports/issue-detail.query.js';
import { blockerView } from './in-memory-backlog.query.js';
import type { IssueRef } from '../domain/issue-ref.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';
import type { InMemoryLabelRepository } from './in-memory-label.repository.js';

const STORED_AT = new Date('2026-01-01T00:00:00.000Z');

/** Fake of the issue card read model over the in-memory repositories. */
export class InMemoryIssueDetailQuery extends IssueDetailQuery {
  constructor(
    private readonly issues: InMemoryIssueRepository,
    private readonly labels: InMemoryLabelRepository,
  ) {
    super();
  }

  async find(projectId: string, ref: IssueRef): Promise<IssueDetailView | null> {
    const issue = await this.issues.findByRefForUpdate(projectId, ref);
    if (issue === null) return null;
    const epic =
      issue.epicId === null ? null : await this.issues.findInProject(projectId, issue.epicId);
    const labels: IssueDetailLabelView[] = (await this.labels.listInProject(projectId))
      .filter((label) => issue.labelIds.ids.includes(label.id))
      .map((label) => ({ id: label.id, name: label.name.value, color: label.color }));
    return {
      id: issue.id,
      number: issue.number,
      type: issue.type,
      title: issue.title.value,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints?.value ?? null,
      description: issue.description?.doc ?? null,
      acceptanceCriteria: issue.acceptanceCriteria.items.map(({ text, done }) => ({ text, done })),
      reporterId: issue.reporterId,
      assigneeId: issue.assigneeId,
      sprintId: issue.sprintId,
      epic: epic === null ? null : { id: epic.id, number: epic.number, title: epic.title.value },
      blocker: blockerView(this.issues.inProject(projectId), issue.blocker),
      labels,
      createdAt: STORED_AT,
      updatedAt: STORED_AT,
    };
  }
}
