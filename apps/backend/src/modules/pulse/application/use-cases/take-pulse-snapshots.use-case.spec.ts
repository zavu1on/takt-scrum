import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseIssueStatuses } from '../../domain/pulse-issue.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseCheckIns } from '../../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../../testing/in-memory-pulse-participants.js';
import { InMemoryPulseProjects } from '../../testing/in-memory-pulse-projects.js';
import { InMemoryPulseSnapshots } from '../../testing/in-memory-pulse-snapshots.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../../testing/in-memory-saved-pulses.js';
import { aPulseIssue } from '../../testing/pulse.factory.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';
import { ImmediateUnitOfWork } from '../../../issues/testing/immediate-unit-of-work.js';
import { ArrhythmiaHandlers } from '../arrhythmia-handlers.js';
import { SprintPulseRecorder } from '../sprint-pulse-recorder.js';
import { TakePulseSnapshotsUseCase } from './take-pulse-snapshots.use-case.js';

const day = (text: string) => CalendarDate.parse(text);

// 2027-01-11 is a Monday. "Acme" lives in Europe/Moscow (UTC+3) and "Beta" in Asia/Tokyo (UTC+9).
const MOSCOW_1800 = '2027-01-11T15:00:00Z';

/** No snapshot is taken yet. Each sprint runs from 4 to 17 January with 10 of 20 SP done. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const issues = new InMemoryPulseIssues();
  const participants = new InMemoryPulseParticipants();
  const projects = new InMemoryPulseProjects();
  const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
  const snapshots = new InMemoryPulseSnapshots();
  const clock = new FixedClock(new Date(MOSCOW_1800));
  const config = PulseConfig.default();
  const saved = new InMemorySavedPulses();
  const meter = new SprintPulseMeter(
    sprints,
    issues,
    new InMemoryPulseCheckIns(),
    participants,
    config,
  );
  const useCase = new TakePulseSnapshotsUseCase(
    sprints,
    projects,
    calendars,
    snapshots,
    new SprintPulseRecorder(
      sprints,
      meter,
      saved,
      config,
      new ImmediateUnitOfWork(),
      new ArrhythmiaHandlers(),
      new FixedClock(new Date('2027-01-11T09:00:00Z')),
    ),
    clock,
    config,
  );

  /** An active sprint of its own project. */
  const addSprint = (sprintId: string, organizationId: string, projectKey: string) => {
    const projectId = `project-${projectKey}`;
    projects.add(projectId, projectKey);
    sprints.add(
      projectId,
      {
        id: sprintId,
        isActive: true,
        period: { start: day('2027-01-04'), end: day('2027-01-17') },
        committedPoints: 20,
        startedAt: new Date('2027-01-04T07:00:00Z'),
      },
      { log: [], committedIssueCount: 2 },
      organizationId,
    );
    issues.put(sprintId, [
      aPulseIssue({ storyPoints: 10, status: PulseIssueStatuses.Done }),
      aPulseIssue({ storyPoints: 10 }),
    ]);
  };
  const runAt = (moment: string) => {
    clock.set(new Date(moment));
    return useCase.execute();
  };
  const taken = async (sprintId: string) =>
    (await snapshots.listBySprint(sprintId)).map(({ date, score }) => [date.toString(), score]);

  const savedScore = async (sprintId: string) =>
    (await saved.find([sprintId])).get(sprintId)?.calculation?.score;

  const runFor = (moment: string, organizationId: string) => {
    clock.set(new Date(moment));
    return useCase.execute({ organizationId });
  };

  return {
    runFor,
    sprints,
    issues,
    participants,
    projects,
    calendars,
    addSprint,
    runAt,
    taken,
    savedScore,
  };
}

describe('TakePulseSnapshotsUseCase', () => {
  it('takes a snapshot only where the organization has reached 18:00', async () => {
    const { calendars, addSprint, runAt, taken } = setUp();
    calendars.set('beta', 'Asia/Tokyo');
    addSprint('sprint-acme', 'acme', 'TKT');
    addSprint('sprint-beta', 'beta', 'WEB');

    const result = await runAt('2027-01-11T09:00:00Z');

    expect(result).toEqual({ taken: ['sprint-beta'], failures: [] });
    expect(await taken('sprint-beta')).toEqual([['2027-01-11', 100]]);
    expect(await taken('sprint-acme')).toEqual([]);
  });

  it('takes snapshots only of the named organization when one is given', async () => {
    const { addSprint, runFor, taken, savedScore } = setUp();
    addSprint('sprint-acme', 'acme', 'TKT');
    addSprint('sprint-demo', 'demo', 'WEB');

    const result = await runFor(MOSCOW_1800, 'demo');

    expect(result).toEqual({ taken: ['sprint-demo'], failures: [] });
    expect(await taken('sprint-acme')).toEqual([]);
    expect(await savedScore('sprint-acme')).toBeUndefined();
  });

  it('leaves a sprint alone that already has the snapshot of today', async () => {
    const { issues, addSprint, runAt, taken } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');
    await runAt(MOSCOW_1800);
    issues.put('sprint-acme', [aPulseIssue({ storyPoints: 20 })]);

    const result = await runAt('2027-01-11T15:15:00Z');

    expect(result).toEqual({ taken: [], failures: [] });
    expect(await taken('sprint-acme')).toEqual([['2027-01-11', 100]]);
  });

  it('takes the other snapshots when one sprint fails and retries it on the next run', async () => {
    const { participants, addSprint, runAt, taken } = setUp();
    addSprint('sprint-web', 'org-1', 'WEB');
    addSprint('sprint-tkt', 'org-1', 'TKT');
    const broken = new Error('broken');
    const list = participants.list.bind(participants);
    participants.list = async (organizationId, projectKey) => {
      if (projectKey === 'WEB') throw broken;
      return list(organizationId, projectKey);
    };

    const first = await runAt(MOSCOW_1800);
    participants.list = list;
    const second = await runAt('2027-01-11T15:15:00Z');

    expect(first).toEqual({
      taken: ['sprint-tkt'],
      failures: [{ sprintId: 'sprint-web', error: broken }],
    });
    expect(second).toEqual({ taken: ['sprint-web'], failures: [] });
    expect(await taken('sprint-web')).toEqual([['2027-01-11', 100]]);
  });

  it('takes no snapshot of a sprint that is completed during the run', async () => {
    const { sprints, issues, addSprint, runAt, taken } = setUp();
    addSprint('sprint-web', 'org-1', 'WEB');
    addSprint('sprint-tkt', 'org-1', 'TKT');
    const list = issues.list.bind(issues);
    issues.list = async (request) => {
      if (request.sprintId === 'sprint-web') {
        // The completion moves the open issues out of the sprint.
        const sprint = await sprints.find(request.projectId, request.sprintId);
        sprints.add(request.projectId, { ...sprint!, isActive: false });
        issues.put(request.sprintId, [
          aPulseIssue({ storyPoints: 10, status: PulseIssueStatuses.Done }),
        ]);
      }
      return list(request);
    };

    const result = await runAt(MOSCOW_1800);

    expect(result).toEqual({ taken: ['sprint-tkt'], failures: [] });
    expect(await taken('sprint-web')).toEqual([]);
    expect(await taken('sprint-tkt')).toEqual([['2027-01-11', 100]]);
  });

  it('takes the snapshot at 21:00 with the score of that moment', async () => {
    const { issues, addSprint, runAt, taken } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');
    // Since 18:00 all the work was reopened, and the server was down.
    issues.put('sprint-acme', [aPulseIssue({ storyPoints: 20 })]);

    await runAt('2027-01-11T18:00:00Z');

    // 20 of 20 SP are left on the second Monday: the pace is 0.
    expect(await taken('sprint-acme')).toEqual([['2027-01-11', 59]]);
  });

  it('does not take the snapshot of a day that has passed', async () => {
    const { addSprint, runAt, taken } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');

    // 09:00 in Moscow on Tuesday.
    await runAt('2027-01-12T06:00:00Z');

    expect(await taken('sprint-acme')).toEqual([]);
  });

  it('takes the snapshot of the first day for a sprint started after 18:00', async () => {
    const { addSprint, runAt, taken } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');

    // 19:15 in Moscow on 4 January.
    await runAt('2027-01-04T16:15:00Z');

    expect(await taken('sprint-acme')).toEqual([['2027-01-04', 100]]);
  });

  it('takes no snapshot of a sprint whose project or organization the reads leave out', async () => {
    const { sprints, addSprint, runAt, taken } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');
    const [sprint] = await sprints.listActive();
    sprints.add('project-archived', { ...sprint!, id: 'sprint-archived' });

    const result = await runAt(MOSCOW_1800);

    expect(result.taken).toEqual(['sprint-acme']);
    expect(await taken('sprint-archived')).toEqual([]);
  });

  it('measures the sprint although its saved Pulse is fresh, and saves the new one', async () => {
    const { issues, addSprint, runAt, taken, savedScore } = setUp();
    addSprint('sprint-acme', 'org-1', 'TKT');
    await runAt(MOSCOW_1800);
    // A change without an event, before the snapshot of the next day of work.
    issues.put('sprint-acme', [aPulseIssue({ storyPoints: 20 })]);

    await runAt('2027-01-12T15:00:00Z');

    expect(await taken('sprint-acme')).toEqual([
      ['2027-01-11', 100],
      ['2027-01-12', 59],
    ]);
    expect(await savedScore('sprint-acme')).toBe(59);
  });
});
