import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { ReplayCardiogram, type ReplayCardiogramDay } from '../ports/replay-cardiogram.js';
import { ReplayConfidence, type ReplayConfidenceDay } from '../ports/replay-confidence.js';
import { ReplayIssues, type ReplayStuckIssues } from '../ports/replay-issues.js';
import { ReplaySprints } from '../ports/replay-sprints.js';
import { RetroSprints } from '../ports/retro-sprints.js';
import { findCompletedSprint } from './completed-sprint.js';

export interface GetSprintReplayCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  sprintNumber: number;
}

export interface SprintReplayView {
  completedOn: CalendarDate;
  cardiogram: { days: readonly ReplayCardiogramDay[] } | null;
  confidenceTrend: ReplayConfidenceDay[];
  stalled: ReplayStuckIssues['stalled'] & { quietDays: number };
  blocked: ReplayStuckIssues['blocked'];
}

/**
 * Gathers the facts of a completed sprint. It writes nothing and takes no locks, because a
 * completed sprint does not change. The caller checks the permission.
 */
@Injectable()
export class GetSprintReplayUseCase {
  constructor(
    private readonly retroSprints: RetroSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly sprints: ReplaySprints,
    private readonly cardiograms: ReplayCardiogram,
    private readonly confidence: ReplayConfidence,
    private readonly issues: ReplayIssues,
  ) {}

  /**
   * @throws RetroSprintNotFoundError when the project has no sprint with the number
   * @throws RetroSprintNotCompletedError when the sprint is planned or active
   */
  async execute(command: GetSprintReplayCommand): Promise<SprintReplayView> {
    const { organizationId, membershipId, projectId, sprintNumber } = command;
    const { id: sprintId } = await findCompletedSprint(this.retroSprints, projectId, sprintNumber);
    const [calendar, sprint] = await Promise.all([
      this.calendars.of(organizationId, membershipId),
      this.sprints.find(projectId, sprintId),
    ]);
    const { stays, ...facts } = sprint;
    const completedOn = calendar.dayOf(facts.completedAt);
    const [cardiogram, confidenceTrend, stuck] = await Promise.all([
      this.cardiograms.ofCompleted({ ...facts, sprintId, calendar }),
      this.confidence.ofCompleted({ sprintId, completedOn, calendar }),
      this.issues.stuck({ projectId, stays, calendar }),
    ]);
    return {
      completedOn,
      cardiogram,
      confidenceTrend,
      stalled: { quietDays: this.issues.quietDays, ...stuck.stalled },
      blocked: stuck.blocked,
    };
  }
}
