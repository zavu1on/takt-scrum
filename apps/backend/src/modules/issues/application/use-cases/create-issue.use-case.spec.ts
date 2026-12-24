import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { EpicCannotBeEstimatedError } from '../../domain/issues.errors.js';
import { IssueTypes } from '../../domain/issue-enums.js';
import { FakeIssueNumberSequence } from '../../testing/fake-issue-number-sequence.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { InMemoryBacklogQuery } from '../../testing/in-memory-backlog.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { IssueCreatedEvent } from '../../domain/issue-event.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { CreateIssueUseCase } from './create-issue.use-case.js';
import { GetBacklogUseCase } from './get-backlog.use-case.js';

describe('CreateIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  const now = new Date('2026-12-15T10:00:00Z');
  let createIssue: CreateIssueUseCase;
  let getBacklog: GetBacklogUseCase;

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    activity = new InMemoryIssueActivityLog();
    createIssue = new CreateIssueUseCase(
      issues,
      new FakeIssueNumberSequence(),
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
    );
    getBacklog = new GetBacklogUseCase(new InMemoryBacklogQuery(issues), new FakeBacklogSprints());
  });

  const create = (
    overrides: {
      projectId?: string;
      title?: string;
      type?: IssueTypes;
      storyPoints?: number | null;
    } = {},
  ) =>
    createIssue.execute({
      organizationId: 'org-1',
      projectId: overrides.projectId ?? 'project-tkt',
      type: overrides.type ?? IssueTypes.Task,
      title: overrides.title ?? 'Настроить CI',
      storyPoints: overrides.storyPoints ?? null,
      reporterId: 'user-anna',
    });

  it('creates an issue with the author from the command', async () => {
    const issue = await create({ storyPoints: 3 });
    expect(issue.key('TKT')).toBe('TKT-1');
    expect(issue.reporterId).toBe('user-anna');
    expect(issue.storyPoints?.value).toBe(3);
  });

  it('records one creation event with the author and the time of the clock', async () => {
    const issue = await create();
    const events = activity.all();
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event).toBeInstanceOf(IssueCreatedEvent);
    expect(event).toMatchObject({
      issueId: issue.id,
      organizationId: 'org-1',
      projectId: 'project-tkt',
      actorId: 'user-anna',
      occurredAt: now,
    });
  });

  it('records no event when the issue is not created', async () => {
    await expect(create({ type: IssueTypes.Epic, storyPoints: 5 })).rejects.toThrow(
      EpicCannotBeEstimatedError,
    );
    expect(activity.all()).toEqual([]);
  });

  it('numbers issues of a project one after another', async () => {
    const keys = [];
    for (let i = 0; i < 3; i += 1) keys.push((await create()).key('TKT'));
    expect(keys).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
  });

  it('numbers another project independently', async () => {
    await create();
    await create();
    const issue = await create({ projectId: 'project-web' });
    expect(issue.key('WEB')).toBe('WEB-1');
  });

  it('does not save an epic with an estimate', async () => {
    await expect(create({ type: IssueTypes.Epic, storyPoints: 5 })).rejects.toThrow(
      EpicCannotBeEstimatedError,
    );
    expect((await getBacklog.execute({ projectId: 'project-tkt' })).sections).toEqual([
      { kind: 'backlog', issues: [] },
    ]);
  });

  it('puts new issues at the end of the backlog', async () => {
    await create({ title: 'Б' });
    await create({ title: 'А' });
    await create({ title: 'В' });
    const {
      sections: [section],
    } = await getBacklog.execute({ projectId: 'project-tkt' });
    expect(section?.issues.map((issue) => issue.title)).toEqual(['Б', 'А', 'В']);
  });
});
