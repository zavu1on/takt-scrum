import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { InvalidSprintNameError, SprintEndsBeforeStartError } from '../../domain/sprints.errors.js';
import { InvalidCalendarDateError } from '../../../../shared/domain/calendar.errors.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintNumberSequence } from '../../testing/in-memory-sprint-number-sequence.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { PlanSprintUseCase } from './plan-sprint.use-case.js';

describe('PlanSprintUseCase', () => {
  let sprints: InMemorySprintRepository;
  let useCase: PlanSprintUseCase;

  const plan = (name: string, startDate: string, endDate: string) =>
    useCase.execute({ organizationId: 'org-1', projectId: 'project-1', name, startDate, endDate });

  beforeEach(() => {
    sprints = new InMemorySprintRepository();
    useCase = new PlanSprintUseCase(
      sprints,
      new InMemorySprintNumberSequence(sprints),
      new ImmediateUnitOfWork(),
    );
  });

  it('creates the first sprint of a project as planned with number 1', async () => {
    const sprint = await plan('Спринт 1', '2027-01-04', '2027-01-17');
    expect(sprint.number).toBe(1);
    expect(sprint.name.value).toBe('Спринт 1');
    expect(sprint.status).toBe(SprintStatuses.Planned);
    expect(sprint.period.start.toString()).toBe('2027-01-04');
    expect(sprint.period.end.toString()).toBe('2027-01-17');
  });

  it('numbers sprints in order', async () => {
    await plan('Спринт 1', '2027-01-04', '2027-01-17');
    const second = await plan('Релиз', '2027-01-18', '2027-01-31');
    expect(second.number).toBe(2);
  });

  it('creates a sprint with past dates that overlaps another sprint', async () => {
    await plan('Спринт 1', '2020-01-04', '2020-01-17');
    const sprint = await plan('Прошлое', '2020-01-01', '2020-01-10');
    expect(sprint.number).toBe(2);
  });

  it('creates a sprint of one day', async () => {
    const sprint = await plan('День', '2027-01-04', '2027-01-04');
    expect(sprint.period.end.toString()).toBe('2027-01-04');
  });

  it('trims the name', async () => {
    const sprint = await plan('  Спринт 1  ', '2027-01-04', '2027-01-17');
    expect(sprint.name.value).toBe('Спринт 1');
  });

  it('rejects an end before the start and saves nothing', async () => {
    await expect(plan('Спринт 1', '2027-01-17', '2027-01-04')).rejects.toThrow(
      SprintEndsBeforeStartError,
    );
    expect(await sprints.listOpen('project-1')).toEqual([]);
  });

  it('rejects an end after the latest supported year and saves nothing', async () => {
    await expect(plan('Спринт 1', '2027-01-04', '9999-12-31')).rejects.toThrow(
      InvalidCalendarDateError,
    );
    expect(await sprints.listOpen('project-1')).toEqual([]);
  });

  it('rejects an empty name', async () => {
    await expect(plan('   ', '2027-01-04', '2027-01-17')).rejects.toThrow(InvalidSprintNameError);
  });
});
