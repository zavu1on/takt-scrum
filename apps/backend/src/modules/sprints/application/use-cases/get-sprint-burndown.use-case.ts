import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { BurndownPeriod } from '../../domain/burndown-period.js';
import { DoneHistory, SprintBurndown } from '../../domain/sprint-burndown.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError, SprintNotStartedError } from '../../domain/sprints.errors.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { type SprintScopeLogEntry, SprintScopeLogReader } from '../sprint-scope-log-reader.js';

export interface GetSprintBurndownCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  number: number;
}

export interface SprintBurndownReport {
  sprint: Sprint;
  burndown: SprintBurndown;
  /** From the oldest entry to the newest, each with its day in the organization. */
  scopeChanges: (SprintScopeLogEntry & { date: CalendarDate })[];
}

/** Builds the burndown of a started sprint from the stored data. Takes no locks. */
@Injectable()
export class GetSprintBurndownUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly calendars: OrganizationCalendar,
    private readonly scope: SprintScopeRepository,
    private readonly scopeLog: SprintScopeLogReader,
    private readonly issues: SprintIssuesGateway,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws SprintNotFoundError when the project has no sprint with the number
   * @throws SprintNotStartedError when the sprint is planned
   * @throws SprintTooLongForBurndownError when the chart would have more than 366 days
   */
  async execute(command: GetSprintBurndownCommand): Promise<SprintBurndownReport> {
    const { projectId } = command;
    const sprint = await this.sprints.findByNumber(projectId, command.number);
    if (sprint === null) {
      throw new SprintNotFoundError(`The project has no sprint ${command.number}`);
    }
    if (sprint.startedAt === null) {
      throw new SprintNotStartedError('A planned sprint has no burndown');
    }
    const calendar = await this.calendars.of(command.organizationId, command.membershipId);
    // Before any history is read: it throws for a sprint that is too long.
    const period = BurndownPeriod.of({
      period: sprint.period,
      calendar,
      startedAt: sprint.startedAt,
      completedAt: sprint.completedAt,
      now: this.clock.now(),
    });
    const [items, log] = await Promise.all([
      this.scope.listItems(sprint.id),
      this.scopeLog.read(projectId, sprint.id),
    ]);
    const histories = new Map(
      (
        await this.issues.statusHistories(
          projectId,
          items.map((item) => item.issueId),
        )
      ).map((history) => [history.issueId, history]),
    );
    const burndown = SprintBurndown.of({
      period,
      issues: items.map((item) => {
        // The database keeps the issue of a record: issues are only soft deleted.
        const history = histories.get(item.issueId)!;
        return {
          issueId: item.issueId,
          committed: item.committed,
          pointsAtAdd: item.pointsAtAdd,
          history: new DoneHistory(history.done, history.changes),
        };
      }),
      changes: log.map((entry) => entry.change),
    });
    const entries = new Map(log.map((entry) => [entry.change.id, entry]));
    return {
      sprint,
      burndown,
      scopeChanges: burndown.scopeChanges.map(({ date, change }) => ({
        ...entries.get(change.id)!,
        date,
      })),
    };
  }
}
