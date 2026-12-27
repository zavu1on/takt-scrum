import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import type { IssueStatuses } from '../../domain/issue-enums.js';
import { type StatusChange, StatusChangesQuery } from '../ports/status-changes.query.js';

export interface ListIssuesMovedByUserCommand {
  projectId: string;
  projectKey: string;
  actorUserId: string;
  calendar: WorkingCalendar;
  day: CalendarDate;
}

export interface MovedIssue {
  key: string;
  title: string;
  status: IssueStatuses;
}

/**
 * Lists the issues whose status the user changed on one day of the organization, one per issue, in
 * the order of the last change. It checks no rights, so the caller does that.
 */
@Injectable()
export class ListIssuesMovedByUserUseCase {
  constructor(private readonly changes: StatusChangesQuery) {}

  async execute(command: ListIssuesMovedByUserCommand): Promise<MovedIssue[]> {
    const { projectId, projectKey, actorUserId, calendar, day } = command;
    // These UTC midnights cover the day in every time zone from UTC-12 to UTC+14.
    const changes = await this.changes.byActor(
      projectId,
      actorUserId,
      new Date(day.addDays(-1).toString()),
      new Date(day.addDays(2).toString()),
    );
    const ofDay = changes.filter((change) => calendar.dayOf(change.occurredAt).equals(day));
    const oldestFirst = ofDay.toSorted(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id),
    );
    // A `Map` keeps the place of the first insert, so the key is removed to move the issue down.
    const byIssue = new Map<string, StatusChange>();
    for (const change of oldestFirst) {
      byIssue.delete(change.issueId);
      byIssue.set(change.issueId, change);
    }
    return [...byIssue.values()].map(({ number, title, status }) => ({
      key: `${projectKey}-${number}`,
      title,
      status,
    }));
  }
}
