import { describe, expect, it } from 'vitest';
import { SystemClock as CheckInsClock } from '../modules/check-ins/infrastructure/system-clock.js';
import { SystemClock as IssuesClock } from '../modules/issues/infrastructure/system-clock.js';
import { SystemClock as OrganizationsClock } from '../modules/organizations/infrastructure/system-clock.js';
import { SystemClock as ProfileClock } from '../modules/profile/infrastructure/system-clock.js';
import { SystemClock as ProjectsClock } from '../modules/projects/infrastructure/system-clock.js';
import { SystemClock as SprintsClock } from '../modules/sprints/infrastructure/system-clock.js';
import { ServerClock } from './server-clock.js';

const GIVEN = new Date('2099-01-04T09:00:00Z');

describe('clocks of the contexts', () => {
  const serverClock = new ServerClock();

  it.each([
    ['organizations', new OrganizationsClock(serverClock)],
    ['projects', new ProjectsClock(serverClock)],
    ['issues', new IssuesClock(serverClock)],
    ['sprints', new SprintsClock(serverClock)],
    ['profile', new ProfileClock(serverClock)],
    ['check-ins', new CheckInsClock(serverClock)],
  ])('%s shows the time of the server clock', (_context, clock) => {
    expect(serverClock.runAt(GIVEN, () => clock.now())).toEqual(GIVEN);
    expect(clock.now().getUTCFullYear()).toBeLessThan(2099);
  });
});
