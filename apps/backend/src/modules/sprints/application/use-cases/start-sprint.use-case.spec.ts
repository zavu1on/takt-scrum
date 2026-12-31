import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import {
  ActiveSprintExistsError,
  InvalidSprintGoalError,
  SprintHasNoIssuesError,
  SprintNotFoundError,
  SprintNotPlannedError,
} from '../../domain/sprints.errors.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FakeSprintIssues } from '../../testing/fake-sprint-issues.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { StartSprintUseCase } from './start-sprint.use-case.js';

describe('StartSprintUseCase', () => {
  const now = new Date('2027-01-05T09:30:00Z');
  let sprints: InMemorySprintRepository;
  let issues: FakeSprintIssues;
  let useCase: StartSprintUseCase;

  const build = () => {
    const gateway = new SprintIssuesGateway();
    gateway.bind(issues);
    return new StartSprintUseCase(
      new FakeProjectLock(),
      sprints,
      gateway,
      new FixedClock(now),
      new ImmediateUnitOfWork(),
    );
  };

  const start = (overrides: { sprintId?: string; projectId?: string; goal?: string } = {}) =>
    useCase.execute({
      organizationId: 'org-1',
      projectId: overrides.projectId ?? 'project-1',
      sprintId: overrides.sprintId ?? 'sprint-1',
      goal: overrides.goal ?? '  Ship the board  ',
      startDate: '2027-01-06',
      endDate: '2027-01-19',
    });

  beforeEach(async () => {
    sprints = new InMemorySprintRepository();
    issues = new FakeSprintIssues([
      { issueId: 'issue-1', storyPoints: 5 },
      { issueId: 'issue-2', storyPoints: 3 },
      { issueId: 'issue-3', storyPoints: null },
    ]);
    await sprints.add(aSprint({ number: 1 }));
    useCase = build();
  });

  it('starts the sprint with the trimmed goal, the new dates and a commitment of 8 points', async () => {
    const sprint = await start();

    expect(sprint.status).toBe(SprintStatuses.Active);
    expect(sprint.goal?.value).toBe('Ship the board');
    expect(sprint.period.start.toString()).toBe('2027-01-06');
    expect(sprint.period.end.toString()).toBe('2027-01-19');
    expect(sprint.startedAt).toEqual(now);
    expect(sprint.committedPoints).toBe(8);
  });

  it('stores one committed scope record per issue at the start time', async () => {
    await start();

    expect(sprints.scopeOf('sprint-1')).toEqual([
      { issueId: 'issue-1', pointsAtAdd: 5, addedAt: now, committed: true },
      { issueId: 'issue-2', pointsAtAdd: 3, addedAt: now, committed: true },
      { issueId: 'issue-3', pointsAtAdd: null, addedAt: now, committed: true },
    ]);
  });

  it('locks the backlog of the project before it reads the sprint', async () => {
    await expect(start({ sprintId: 'unknown' })).rejects.toBeInstanceOf(SprintNotFoundError);

    expect(issues.lockCalls).toBe(1);
  });

  it('refuses an unknown sprint', async () => {
    await expect(start({ sprintId: 'unknown' })).rejects.toBeInstanceOf(SprintNotFoundError);
  });

  it('refuses a sprint of another project and leaves it planned', async () => {
    await expect(start({ projectId: 'project-2' })).rejects.toBeInstanceOf(SprintNotFoundError);

    expect((await sprints.findInProject('project-1', 'sprint-1'))?.status).toBe(
      SprintStatuses.Planned,
    );
  });

  it('refuses a start while another sprint of the project is active', async () => {
    await sprints.add(aSprint({ number: 2, status: SprintStatuses.Active }));

    await expect(start()).rejects.toBeInstanceOf(ActiveSprintExistsError);

    const sprint = await sprints.findInProject('project-1', 'sprint-1');
    expect(sprint?.status).toBe(SprintStatuses.Planned);
    expect(sprint?.goal).toBeNull();
    expect(sprints.scopeOf('sprint-1')).toEqual([]);
  });

  it('refuses a sprint without issues and leaves it unchanged', async () => {
    issues = new FakeSprintIssues([]);
    useCase = build();

    await expect(start()).rejects.toBeInstanceOf(SprintHasNoIssuesError);

    const sprint = await sprints.findInProject('project-1', 'sprint-1');
    expect(sprint?.status).toBe(SprintStatuses.Planned);
    expect(sprint?.committedPoints).toBeNull();
  });

  it('refuses to start the same sprint twice', async () => {
    await start();

    await expect(start({ goal: 'Another goal' })).rejects.toBeInstanceOf(SprintNotPlannedError);

    expect((await sprints.findInProject('project-1', 'sprint-1'))?.goal?.value).toBe(
      'Ship the board',
    );
  });

  it('refuses a goal of spaces before it takes any lock', async () => {
    await expect(start({ goal: '   ' })).rejects.toBeInstanceOf(InvalidSprintGoalError);

    expect(issues.lockCalls).toBe(0);
  });
});
