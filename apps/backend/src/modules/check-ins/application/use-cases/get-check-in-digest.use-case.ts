import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { AverageConfidence } from '../../domain/average-confidence.js';
import type { CheckIn } from '../../domain/check-in.js';
import {
  CheckInSprintNotActiveError,
  CheckInSprintNotFoundError,
} from '../../domain/check-ins.errors.js';
import { ConfidenceTrend, type ConfidenceTrendDay } from '../../domain/confidence-trend.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { CheckInRepository } from '../ports/check-in.repository.js';
import { CheckInIssues, type LinkedIssueRef } from '../ports/check-in-issues.js';
import { CheckInProjects } from '../ports/check-in-projects.js';
import { type CheckInUser, CheckInUsers } from '../ports/check-in-users.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface GetCheckInDigestCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
}

export interface CheckInDigestEntry {
  author: CheckInUser | null;
  checkIn: CheckIn;
  linkedIssues: LinkedIssueRef[];
}

/** What the team reported today in one sprint. */
export interface CheckInDigest {
  date: CalendarDate;
  isWorkingDay: boolean;
  checkIns: CheckInDigestEntry[];
  /** The people who are expected to check in and did not do it today. */
  missing: CheckInUser[];
  averageConfidence: number | null;
  trend: ConfidenceTrendDay[];
}

/** Reads the digest of a sprint of a project. The caller checks the permission. */
@Injectable()
export class GetCheckInDigestUseCase {
  constructor(
    private readonly checkIns: CheckInRepository,
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
    private readonly projects: CheckInProjects,
    private readonly users: CheckInUsers,
    private readonly issues: CheckInIssues,
  ) {}

  /**
   * @throws CheckInSprintNotFoundError when the project has no such sprint
   * @throws CheckInSprintNotActiveError when the sprint is not active
   */
  async execute(command: GetCheckInDigestCommand): Promise<CheckInDigest> {
    const sprint = await this.sprints.find(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new CheckInSprintNotFoundError(`Sprint not found: ${command.sprintId}`);
    }
    if (!sprint.isActive) {
      throw new CheckInSprintNotActiveError('Only an active sprint has a digest');
    }
    const calendar = await this.calendars.of(command.organizationId, command.membershipId);
    const date = calendar.dayOf(this.clock.now());
    const trend = ConfidenceTrend.of({
      reports: await this.checkIns.confidenceByDay(command.sprintId),
      calendar,
      today: date,
    });
    if (!calendar.isWorkingDay(date)) {
      return {
        date,
        isWorkingDay: false,
        checkIns: [],
        missing: [],
        averageConfidence: null,
        trend,
      };
    }
    const sent = await this.checkIns.listByDay(command.sprintId, date);
    const authors = await this.users.findByIds(sent.map((checkIn) => checkIn.userId));
    const byId = new Map(authors.map((user) => [user.userId, user]));
    // One read for all issues of the day, then each check-in takes its own in the order of choice.
    const refs = await this.issues.refs({
      organizationId: command.organizationId,
      projectKey: command.projectKey,
      issueIds: [...new Set(sent.flatMap((checkIn) => checkIn.linkedIssues.ids))],
    });
    const refById = new Map(refs.map((ref) => [ref.id, ref]));
    const expected = await this.projects.listExpected(command, command.projectKey);
    const senders = new Set(sent.map((checkIn) => checkIn.userId));
    return {
      date,
      trend,
      averageConfidence: AverageConfidence.of(sent.map((checkIn) => checkIn.confidence)),
      missing: expected.filter((user) => !senders.has(user.userId)),
      isWorkingDay: true,
      checkIns: sent.map((checkIn) => ({
        author: byId.get(checkIn.userId) ?? null,
        checkIn,
        linkedIssues: checkIn.linkedIssues.ids.flatMap((id) => refById.get(id) ?? []),
      })),
    };
  }
}
