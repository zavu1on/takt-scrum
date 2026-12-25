import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { ConfidenceWindow } from '../domain/confidence-window.js';
import { PulseConfig } from '../domain/pulse-config.js';
import { SprintDays } from '../domain/sprint-days.js';
import { SprintPulse } from '../domain/sprint-pulse.js';
import { PulseCheckIns } from './ports/pulse-check-ins.js';
import { PulseIssues } from './ports/pulse-issues.js';
import { PulseParticipants } from './ports/pulse-participants.js';
import { type PulseSprint, PulseSprints } from './ports/pulse-sprints.js';

export interface SprintPulseMeasurement {
  organizationId: string;
  projectId: string;
  projectKey: string;
  sprint: PulseSprint;
  calendar: WorkingCalendar;
  today: CalendarDate;
}

/**
 * Reads the facts of a sprint and measures its Pulse. The page and the daily snapshot share it, so
 * their scores cannot differ. It checks neither the reader nor the status of the sprint.
 */
@Injectable()
export class SprintPulseMeter {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly issues: PulseIssues,
    private readonly checkIns: PulseCheckIns,
    private readonly participants: PulseParticipants,
    private readonly config: PulseConfig,
  ) {}

  async measure(measurement: SprintPulseMeasurement): Promise<SprintPulse> {
    const { organizationId, projectId, projectKey, sprint, calendar, today } = measurement;
    const sprintId = sprint.id;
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
        participantIds: await this.participants.list(organizationId, projectKey),
        calendar,
        today,
      },
      this.config,
    );
  }
}
