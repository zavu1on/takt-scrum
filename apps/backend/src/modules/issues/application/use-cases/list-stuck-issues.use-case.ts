import { Injectable } from '@nestjs/common';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import type { IssueAging } from '../../domain/issue-aging.js';
import { IssueWorkHistory, type TimeSpan } from '../../domain/issue-work-history.js';
import { SprintIssuesQuery } from '../ports/sprint-issues.query.js';

/** The most issues that each list names. */
const LISTED_ISSUES_MAX = 5;

export interface ListStuckIssuesCommand {
  projectId: string;
  /** The times in which issues were in the sprint; one issue may have several. */
  stays: readonly (TimeSpan & { issueId: string })[];
  calendar: WorkingCalendar;
}

export interface StuckIssue {
  number: number;
  title: string;
  deleted: boolean;
}

export interface StuckIssueLists {
  stalled: { total: number; issues: (StuckIssue & { aging: IssueAging })[] };
  blocked: { total: number; issues: (StuckIssue & { days: number })[] };
}

/**
 * Says which issues of a sprint stalled or were blocked while they were in it. It checks no rights, so the caller
 * does that.
 */
@Injectable()
export class ListStuckIssuesUseCase {
  constructor(private readonly query: SprintIssuesQuery) {}

  async execute(command: ListStuckIssuesCommand): Promise<StuckIssueLists> {
    const { projectId, stays, calendar } = command;
    const issueIds = [...new Set(stays.map((stay) => stay.issueId))];
    const histories = await this.query.workHistories(projectId, issueIds);
    const read = histories.map(({ id, number, title, deleted, ...facts }) => ({
      issue: { number, title, deleted },
      history: new IssueWorkHistory(facts),
      stays: stays.filter((stay) => stay.issueId === id),
    }));
    const stalled = read.flatMap(({ issue, history, stays: own }) => {
      const aging = history.longestStallIn(own, calendar);
      return aging === null ? [] : [{ ...issue, aging }];
    });
    const blocked = read.flatMap(({ issue, history, stays: own }) => {
      const days = history.blockedDaysIn(own, calendar);
      return days === 0 ? [] : [{ ...issue, days }];
    });
    stalled.sort((a, b) => b.aging.days - a.aging.days || a.number - b.number);
    blocked.sort((a, b) => b.days - a.days || a.number - b.number);
    return {
      stalled: { total: stalled.length, issues: stalled.slice(0, LISTED_ISSUES_MAX) },
      blocked: { total: blocked.length, issues: blocked.slice(0, LISTED_ISSUES_MAX) },
    };
  }
}
