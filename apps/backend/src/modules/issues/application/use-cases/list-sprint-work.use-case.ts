import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { StaleIssueRule } from '../../domain/stale-issue-rule.js';
import { SprintIssuesQuery, type SprintWorkView } from '../ports/sprint-issues.query.js';

export interface ListSprintWorkCommand {
  projectId: string;
  sprintId: string;
  calendar: WorkingCalendar;
  today: CalendarDate;
}

/** An issue of the sprint with its stale flag. */
export type SprintWorkIssue = Omit<SprintWorkView, 'statusChangedAt'> & { stale: boolean };

/**
 * Lists the issues of a sprint that are not deleted and says which ones have stopped moving.
 * It checks no rights, so the caller does that.
 */
@Injectable()
export class ListSprintWorkUseCase {
  private readonly staleRule = new StaleIssueRule();

  constructor(private readonly query: SprintIssuesQuery) {}

  async execute(command: ListSprintWorkCommand): Promise<SprintWorkIssue[]> {
    const { projectId, sprintId, calendar, today } = command;
    const issues = await this.query.workIssues(projectId, sprintId);
    return issues.map(({ statusChangedAt, ...issue }) => ({
      ...issue,
      stale: this.staleRule.isStale({ status: issue.status, statusChangedAt }, calendar, today),
    }));
  }
}
