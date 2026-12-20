import { describe, expect, it } from 'vitest';
import { aSprint } from '../testing/sprint.factory.js';
import { CalendarDate } from './calendar-date.js';
import { SprintName } from './sprint-name.js';
import { SprintPeriod } from './sprint-period.js';
import { SprintStatuses } from './sprint-statuses.js';
import { Sprint } from './sprint.js';

describe('Sprint', () => {
  it('is planned when it is created', () => {
    const period = new SprintPeriod(
      CalendarDate.parse('2027-01-04'),
      CalendarDate.parse('2027-01-17'),
    );
    const sprint = Sprint.plan({
      id: 'sprint-1',
      organizationId: 'org-1',
      projectId: 'project-1',
      number: 1,
      name: SprintName.of('Спринт 1'),
      period,
    });
    expect(sprint.status).toBe(SprintStatuses.Planned);
    expect(sprint.number).toBe(1);
    expect(sprint.name.value).toBe('Спринт 1');
    expect(sprint.period.start.toString()).toBe('2027-01-04');
    expect(sprint.period.end.toString()).toBe('2027-01-17');
  });

  it('restores a stored sprint without checking the creation rules', () => {
    const sprint = aSprint({ status: SprintStatuses.Completed, name: ' ' });
    expect(sprint.status).toBe(SprintStatuses.Completed);
    expect(sprint.name.value).toBe(' ');
  });
});
