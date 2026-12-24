import { beforeEach, describe, expect, it } from 'vitest';
import { aSprint } from '../../testing/sprint.factory.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationTimeZone } from '../../testing/in-memory-organization-time-zone.js';
import { InMemorySprintNumberSequence } from '../../testing/in-memory-sprint-number-sequence.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { GetSprintDefaultsUseCase } from './get-sprint-defaults.use-case.js';

const MOSCOW_NOON = new Date('2027-01-04T09:00:00Z');

describe('GetSprintDefaultsUseCase', () => {
  let sprints: InMemorySprintRepository;
  let sequence: InMemorySprintNumberSequence;
  let timeZone: InMemoryOrganizationTimeZone;

  const run = (now: Date, lengthDays = 14) =>
    new GetSprintDefaultsUseCase(sprints, sequence, timeZone, new FixedClock(now)).execute({
      organizationId: 'org-1',
      membershipId: 'membership-1',
      projectId: 'project-1',
      sprintLengthDays: lengthDays,
    });

  beforeEach(() => {
    sprints = new InMemorySprintRepository();
    sequence = new InMemorySprintNumberSequence(sprints);
    timeZone = new InMemoryOrganizationTimeZone('Europe/Moscow');
  });

  it('proposes number 1 and a period from today for a project without sprints', async () => {
    const defaults = await run(MOSCOW_NOON);
    expect(defaults.number).toBe(1);
    expect(defaults.period.start.toString()).toBe('2027-01-04');
    expect(defaults.period.end.toString()).toBe('2027-01-17');
  });

  it('proposes number 2 and the day after the previous sprint', async () => {
    await sprints.add(aSprint({ number: 1, startDate: '2027-01-04', endDate: '2027-01-17' }));
    const defaults = await run(MOSCOW_NOON);
    expect(defaults.number).toBe(2);
    expect(defaults.period.start.toString()).toBe('2027-01-18');
    expect(defaults.period.end.toString()).toBe('2027-01-31');
  });

  it('starts today when the previous sprint ended in the past', async () => {
    await sprints.add(aSprint({ number: 1, startDate: '2027-01-04', endDate: '2027-01-17' }));
    const defaults = await run(new Date('2027-03-01T09:00:00Z'));
    expect(defaults.period.start.toString()).toBe('2027-03-01');
    expect(defaults.period.end.toString()).toBe('2027-03-14');
  });

  it('starts after the latest end date, not after the sprint with the highest number', async () => {
    await sprints.add(aSprint({ number: 1, startDate: '2027-02-01', endDate: '2027-02-28' }));
    await sprints.add(aSprint({ number: 2, startDate: '2027-01-04', endDate: '2027-01-17' }));
    const defaults = await run(MOSCOW_NOON);
    expect(defaults.number).toBe(3);
    expect(defaults.period.start.toString()).toBe('2027-03-01');
  });

  it('uses the sprint length of the project', async () => {
    const defaults = await run(MOSCOW_NOON, 7);
    expect(defaults.period.start.toString()).toBe('2027-01-04');
    expect(defaults.period.end.toString()).toBe('2027-01-10');
  });

  it('takes today in the time zone of the organization', async () => {
    timeZone = new InMemoryOrganizationTimeZone('Asia/Tokyo');
    const defaults = await run(new Date('2027-01-04T16:00:00Z'));
    expect(defaults.period.start.toString()).toBe('2027-01-05');
  });
});
