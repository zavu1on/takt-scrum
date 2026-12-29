import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
  type SprintStatusHistoryView,
  type SprintWorkHistoryView,
  type SprintWorkView,
} from '../application/ports/sprint-issues.query.js';
import { IssueFields } from '../domain/issue-change.js';
import { IssueStatuses } from '../domain/issue-enums.js';
import { IssueEventTypes } from '../domain/issue-event.js';
import type { BlockEvent, StatusChange } from '../domain/issue-work-history.js';

@Injectable()
export class PrismaSprintIssuesQuery extends SprintIssuesQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]> {
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, sprintId, deletedAt: null },
      select: { storyPoints: true, status: true },
    });
    return rows.map((row) => ({
      storyPoints: row.storyPoints,
      done: row.status === IssueStatuses.Done,
    }));
  }

  async workIssues(projectId: string, sprintId: string): Promise<SprintWorkView[]> {
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, sprintId, deletedAt: null },
      select: {
        id: true,
        number: true,
        title: true,
        storyPoints: true,
        status: true,
        assigneeId: true,
        isBlocked: true,
        statusChangedAt: true,
      },
    });
    // The database enum and the domain enum hold the same literal values.
    return rows.map(({ isBlocked, status, ...row }) => ({
      ...row,
      status: status as IssueStatuses,
      blocked: isBlocked,
    }));
  }

  async issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]> {
    // Deleted issues are read on purpose: the scope log keeps naming them.
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, id: { in: [...issueIds] } },
      select: { id: true, number: true, title: true, deletedAt: true },
    });
    return rows.map(({ deletedAt, ...row }) => ({ ...row, deleted: deletedAt !== null }));
  }

  async statusHistories(
    projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintStatusHistoryView[]> {
    const ids = [...issueIds];
    const [issues, events] = await Promise.all([
      // Deleted issues are read on purpose: they were in the sprint until they were deleted.
      this.prisma.db.issue.findMany({
        where: { projectId, id: { in: ids } },
        select: { id: true, status: true },
      }),
      this.prisma.db.activityEvent.findMany({
        where: {
          projectId,
          issueId: { in: ids },
          type: IssueEventTypes.IssueUpdated,
          payload: { path: ['field'], equals: IssueFields.Status },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { issueId: true, payload: true, createdAt: true },
      }),
    ]);
    const histories = new Map<string, SprintStatusHistoryView>(
      issues.map((issue) => [
        issue.id,
        { issueId: issue.id, done: issue.status === IssueStatuses.Done, changes: [] },
      ]),
    );
    for (const { issueId, payload, createdAt } of events) {
      // The filter keeps only status changes, and they name both statuses.
      const { from, to } = payload as { from: string; to: string };
      histories.get(issueId!)?.changes.push({
        at: createdAt,
        wasDone: from === IssueStatuses.Done,
        isDone: to === IssueStatuses.Done,
      });
    }
    return [...histories.values()];
  }

  async workHistories(
    projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintWorkHistoryView[]> {
    const ids = [...issueIds];
    const [issues, events] = await Promise.all([
      // Deleted issues are read on purpose: they were in the sprint until they were deleted.
      this.prisma.db.issue.findMany({
        where: { projectId, id: { in: ids } },
        select: { id: true, number: true, title: true, status: true, deletedAt: true },
      }),
      this.prisma.db.activityEvent.findMany({
        where: {
          projectId,
          issueId: { in: ids },
          OR: [
            {
              type: IssueEventTypes.IssueUpdated,
              payload: { path: ['field'], equals: IssueFields.Status },
            },
            { type: { in: [IssueEventTypes.IssueBlocked, IssueEventTypes.IssueUnblocked] } },
          ],
        },
        // Ids are UUID v7, so they keep the order of events of the same millisecond.
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { issueId: true, type: true, payload: true, createdAt: true },
      }),
    ]);
    const histories = issues.map(({ status, deletedAt, ...issue }) => ({
      ...issue,
      deleted: deletedAt !== null,
      status: status as IssueStatuses,
      statusChanges: [] as StatusChange[],
      blockEvents: [] as BlockEvent[],
    }));
    const byId = new Map(histories.map((history) => [history.id, history]));
    for (const { issueId, type, payload, createdAt } of events) {
      const history = byId.get(issueId!);
      if (type === IssueEventTypes.IssueUpdated) {
        // The filter keeps only status changes, and they name both statuses.
        const { from, to } = payload as { from: IssueStatuses; to: IssueStatuses };
        history?.statusChanges.push({ at: createdAt, from, to });
      } else {
        history?.blockEvents.push({
          at: createdAt,
          blocked: type === IssueEventTypes.IssueBlocked,
        });
      }
    }
    return histories;
  }
}
