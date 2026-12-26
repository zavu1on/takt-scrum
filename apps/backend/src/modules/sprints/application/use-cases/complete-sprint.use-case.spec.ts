import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { SprintPulseReading, SprintPulseZones } from '../../domain/sprint-pulse-reading.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { SprintNotActiveError, SprintNotFoundError } from '../../domain/sprints.errors.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FakeSprintIssues } from '../../testing/fake-sprint-issues.js';
import { FakeSprintPulse } from '../../testing/fake-sprint-pulse.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationTimeZone } from '../../testing/in-memory-organization-time-zone.js';
import { InMemorySprintNumberSequence } from '../../testing/in-memory-sprint-number-sequence.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintPulseGateway } from '../sprint-pulse-gateway.js';
import { CompleteSprintUseCase } from './complete-sprint.use-case.js';
import { GetSprintDefaultsUseCase } from './get-sprint-defaults.use-case.js';
import { PlanSprintUseCase } from './plan-sprint.use-case.js';

describe('CompleteSprintUseCase', () => {
  // Already 11 January in Moscow.
  const now = new Date('2027-01-11T09:30:00Z');
  let sprints: InMemorySprintRepository;
  let issues: FakeSprintIssues;
  let pulse: FakeSprintPulse;
  let projects: FakeProjectLock;
  let useCase: CompleteSprintUseCase;

  const build = () => {
    const gateway = new SprintIssuesGateway();
    gateway.bind(issues);
    const pulseGateway = new SprintPulseGateway();
    pulseGateway.bind(pulse);
    const clock = new FixedClock(now);
    const sequence = new InMemorySprintNumberSequence(sprints);
    const unitOfWork = new ImmediateUnitOfWork();
    return new CompleteSprintUseCase(
      projects,
      sprints,
      gateway,
      pulseGateway,
      new GetSprintDefaultsUseCase(
        sprints,
        sequence,
        new InMemoryOrganizationTimeZone('Europe/Moscow'),
        clock,
      ),
      new PlanSprintUseCase(sprints, sequence, unitOfWork),
      clock,
      unitOfWork,
    );
  };

  const complete = (
    target: { openIssuesTo: 'backlog' } | { openIssuesTo: 'next_sprint'; newSprintName: string },
    sprintId = 'sprint-1',
  ) =>
    useCase.execute({
      organizationId: 'org-1',
      membershipId: 'membership-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      sprintLengthDays: 14,
      sprintId,
      ...target,
    });

  beforeEach(async () => {
    sprints = new InMemorySprintRepository();
    issues = new FakeSprintIssues([
      { issueId: 'issue-1', storyPoints: 5, done: true },
      { issueId: 'issue-2', storyPoints: 3 },
      { issueId: 'issue-3', storyPoints: null },
    ]);
    pulse = new FakeSprintPulse();
    projects = new FakeProjectLock(issues.calls);
    await sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    useCase = build();
  });

  it('completes the sprint with the points of the done issues and stores the result', async () => {
    const sprint = await complete({ openIssuesTo: 'backlog' });

    expect(sprint.status).toBe(SprintStatuses.Completed);
    expect(sprint.completedPoints).toBe(5);
    expect(sprint.completedAt).toEqual(now);
    expect(sprints.completionOf('sprint-1')?.openIssueIds).toEqual(['issue-2', 'issue-3']);
  });

  it('stores the Pulse of the sprint at the completion', async () => {
    pulse.readingOf('sprint-1', SprintPulseReading.of(76, SprintPulseZones.Skip));

    const sprint = await complete({ openIssuesTo: 'backlog' });

    expect(sprint.finalPulse).toMatchObject({ score: 76, zone: 'skip' });
    expect(pulse.requests).toEqual([
      {
        organizationId: 'org-1',
        sprints: [{ sprintId: 'sprint-1', projectId: 'project-1', projectKey: 'TKT' }],
      },
    ]);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('No Pulse'))],
    ['gives no reading', () => Promise.resolve(new Map())],
  ])('changes nothing when the measurement of the Pulse %s', async (_name, measure) => {
    vi.spyOn(pulse, 'measure').mockImplementation(measure);

    await expect(complete({ openIssuesTo: 'backlog' })).rejects.toThrow('Pulse');

    expect((await sprints.findInProject('project-1', 'sprint-1'))?.status).toBe(
      SprintStatuses.Active,
    );
    expect(sprints.completionOf('sprint-1')).toBeNull();
    expect(issues.carriedOver).toEqual([]);
  });

  it('puts the open issues into the backlog in their order', async () => {
    await complete({ openIssuesTo: 'backlog' });

    expect(issues.carriedOver).toEqual([
      { projectId: 'project-1', issueIds: ['issue-2', 'issue-3'], sprintId: null },
    ]);
  });

  it('locks the project, the backlog and the sprint before it reads the issues', async () => {
    const find = sprints.findInProjectForUpdate.bind(sprints);
    vi.spyOn(sprints, 'findInProjectForUpdate').mockImplementation((projectId, sprintId) => {
      issues.calls.push('lockSprint');
      return find(projectId, sprintId);
    });

    const measure = pulse.measure.bind(pulse);
    vi.spyOn(pulse, 'measure').mockImplementation((request) => {
      issues.calls.push('measurePulse');
      return measure(request);
    });

    await complete({ openIssuesTo: 'backlog' });

    expect(issues.calls).toEqual([
      'lockProject',
      'lockBacklog',
      'lockSprint',
      'listIssues',
      'measurePulse',
      'carryOver',
    ]);
  });

  it.each([
    ['an unknown sprint', 'unknown'],
    ['a sprint of another project', 'sprint-7'],
  ])('refuses %s without changes', async (_name, sprintId) => {
    await sprints.add(
      aSprint({ number: 7, projectId: 'project-2', status: SprintStatuses.Active }),
    );

    await expect(complete({ openIssuesTo: 'backlog' }, sprintId)).rejects.toBeInstanceOf(
      SprintNotFoundError,
    );

    expect(sprints.completionOf(sprintId)).toBeNull();
    expect(issues.carriedOver).toEqual([]);
    expect((await sprints.findInProject('project-2', 'sprint-7'))?.status).toBe(
      SprintStatuses.Active,
    );
  });

  it.each([SprintStatuses.Planned, SprintStatuses.Completed])(
    'refuses a %s sprint without changes',
    async (status) => {
      await sprints.add(aSprint({ number: 2, status }));

      await expect(
        complete({ openIssuesTo: 'next_sprint', newSprintName: 'Спринт 3' }, 'sprint-2'),
      ).rejects.toBeInstanceOf(SprintNotActiveError);

      expect(pulse.requests).toEqual([]);
      expect(sprints.completionOf('sprint-2')).toBeNull();
      expect(issues.carriedOver).toEqual([]);
      expect(sprints.highestNumber('project-1')).toBe(2);
      expect((await sprints.findInProject('project-1', 'sprint-2'))?.status).toBe(status);
    },
  );

  describe('the next sprint', () => {
    const next = { openIssuesTo: 'next_sprint', newSprintName: 'Спринт 9' } as const;

    it('takes the planned sprint with the earliest start date, then the least number', async () => {
      await sprints.add(aSprint({ number: 2, startDate: '2027-02-01', endDate: '2027-02-14' }));
      await sprints.add(aSprint({ number: 4, startDate: '2027-01-18', endDate: '2027-01-31' }));
      await sprints.add(aSprint({ number: 3, startDate: '2027-01-18', endDate: '2027-01-31' }));

      await complete(next);

      expect(issues.carriedOver).toEqual([
        { projectId: 'project-1', issueIds: ['issue-2', 'issue-3'], sprintId: 'sprint-3' },
      ]);
      expect(sprints.highestNumber('project-1')).toBe(4);
    });

    it('creates a sprint with the given name, the next number and the default dates', async () => {
      await complete(next);

      const [created] = await sprints.listOpen('project-1');
      expect(created?.status).toBe(SprintStatuses.Planned);
      expect(created?.name.value).toBe('Спринт 9');
      expect(created?.number).toBe(2);
      expect(created?.period.start.toString()).toBe('2027-01-18');
      expect(created?.period.end.toString()).toBe('2027-01-31');
      expect(issues.carriedOver).toEqual([
        { projectId: 'project-1', issueIds: ['issue-2', 'issue-3'], sprintId: created?.id },
      ]);
    });

    it('creates no sprint and moves nothing when every issue is done', async () => {
      issues = new FakeSprintIssues([{ issueId: 'issue-1', storyPoints: 5, done: true }]);
      useCase = build();

      await complete(next);

      expect(sprints.highestNumber('project-1')).toBe(1);
      expect(issues.carriedOver).toEqual([]);
    });
  });
});
