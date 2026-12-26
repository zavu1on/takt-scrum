import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import type { IssueAction } from '../../issues/application/issue-action-handlers.js';
import { ImmediateUnitOfWork } from '../../issues/testing/immediate-unit-of-work.js';
import { RequestPulseRecalculationUseCase } from '../application/use-cases/request-pulse-recalculation.use-case.js';
import { FixedClock } from '../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../testing/in-memory-organization-calendar.js';
import { InMemoryPulseSprints } from '../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../testing/in-memory-saved-pulses.js';
import { RecordingPulseRecalculationQueue } from '../testing/recording-pulse-recalculation-queue.js';
import { PulseChangeListener } from './pulse-change-listener.js';

const ACTION = {
  organizationId: 'org-1',
  projectId: 'project-tkt',
  issueId: 'issue-1',
  actorUserId: 'anna',
  occurredAt: new Date('2027-01-11T07:00:00Z'),
};

/** Three active sprints of one project. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const saved = new InMemorySavedPulses();
  const ids = ['sprint-1', 'sprint-2', 'sprint-3'];
  for (const id of ids) {
    sprints.add(ACTION.projectId, {
      id,
      isActive: true,
      period: { start: CalendarDate.parse('2027-01-04'), end: CalendarDate.parse('2027-01-17') },
      committedPoints: 10,
      startedAt: null,
    });
  }
  const listener = new PulseChangeListener(
    new ImmediateUnitOfWork(),
    new RequestPulseRecalculationUseCase(
      sprints,
      saved,
      new RecordingPulseRecalculationQueue(),
      new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
      new FixedClock(ACTION.occurredAt),
    ),
  );
  const changed = async () => [...(await saved.find(ids)).keys()].toSorted();
  return { listener, changed };
}

describe('PulseChangeListener', () => {
  const actions: [string, IssueAction, string[]][] = [
    [
      'a change of an issue',
      {
        ...ACTION,
        kind: 'issueChanged',
        sprintId: 'sprint-1',
        assigneeId: null,
        assigned: false,
        statusChange: null,
      },
      ['sprint-1'],
    ],
    [
      'a change of a block',
      { ...ACTION, kind: 'issueBlockChanged', sprintId: 'sprint-1' },
      ['sprint-1'],
    ],
    ['a deletion', { ...ACTION, kind: 'issueDeleted', sprintId: 'sprint-1' }, ['sprint-1']],
    [
      'a move between two sprints',
      { ...ACTION, kind: 'issueSprintChanged', fromSprintId: 'sprint-1', toSprintId: 'sprint-2' },
      ['sprint-1', 'sprint-2'],
    ],
    [
      'a move from the backlog into a sprint',
      { ...ACTION, kind: 'issueSprintChanged', fromSprintId: null, toSprintId: 'sprint-2' },
      ['sprint-2'],
    ],
    ['a change in the backlog', { ...ACTION, kind: 'issueBlockChanged', sprintId: null }, []],
    [
      'a comment',
      { ...ACTION, kind: 'commentAdded', commentId: 'c', assigneeId: null, mentionedUserIds: [] },
      [],
    ],
  ];

  it.each(actions)('marks the sprints of %s', async (_name, action, expected) => {
    const { listener, changed } = setUp();

    await listener.onIssueAction(action);

    expect(await changed()).toEqual(expected);
  });

  it('marks the sprint of a check-in', async () => {
    const { listener, changed } = setUp();

    await listener.onCheckInSent({
      organizationId: 'org-1',
      projectId: ACTION.projectId,
      sprintId: 'sprint-3',
    });

    expect(await changed()).toEqual(['sprint-3']);
  });
});
