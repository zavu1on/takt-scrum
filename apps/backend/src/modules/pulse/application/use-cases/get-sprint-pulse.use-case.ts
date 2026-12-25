import { Injectable } from '@nestjs/common';
import { ConfidenceWindow } from '../../domain/confidence-window.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseSprintNotActiveError, PulseSprintNotFoundError } from '../../domain/pulse.errors.js';
import { SprintDays } from '../../domain/sprint-days.js';
import { SprintPulse } from '../../domain/sprint-pulse.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseCheckIns } from '../ports/pulse-check-ins.js';
import { PulseIssues } from '../ports/pulse-issues.js';
import { PulseParticipants } from '../ports/pulse-participants.js';
import { PulseSprints } from '../ports/pulse-sprints.js';

export interface GetSprintPulseCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
}

/**
 * Measures the Pulse of a sprint of a project at this moment. The caller checks the permission.
 * The reads take no locks, so a change between them is seen by the next call.
 */
@Injectable()
export class GetSprintPulseUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly issues: PulseIssues,
    private readonly checkIns: PulseCheckIns,
    private readonly participants: PulseParticipants,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
    private readonly config: PulseConfig,
  ) {}

  /**
   * @throws PulseSprintNotFoundError when the project has no such sprint
   * @throws PulseSprintNotActiveError when the sprint is not active
   */
  async execute(command: GetSprintPulseCommand): Promise<SprintPulse> {
    const { organizationId, membershipId, projectId, projectKey, sprintId } = command;
    const sprint = await this.sprints.find(projectId, sprintId);
    if (sprint === null) throw new PulseSprintNotFoundError(`Sprint not found: ${sprintId}`);
    if (!sprint.isActive) throw new PulseSprintNotActiveError('Only an active sprint has a Pulse');
    const calendar = await this.calendars.of(organizationId, membershipId);
    const today = calendar.dayOf(this.clock.now());
    const window = ConfidenceWindow.of(calendar, today, this.config.confidenceWindowDays);
    const { log, committedIssueCount } = await this.sprints.scope(sprintId);
    return SprintPulse.measure(
      {
        days: SprintDays.of({ period: sprint.period, calendar, today }),
        issues: await this.issues.list({ projectId, sprintId, calendar, today }),
        quietDays: this.issues.quietDays,
        log,
        committedPoints: sprint.committedPoints,
        committedIssueCount,
        reports: await this.checkIns.reports(sprintId, window.from, window.to),
        participantIds: await this.participants.list({ organizationId, membershipId }, projectKey),
        calendar,
        today,
      },
      this.config,
    );
  }
}
