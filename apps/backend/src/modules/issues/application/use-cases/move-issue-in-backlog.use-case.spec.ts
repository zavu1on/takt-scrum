import { beforeEach, describe, expect, it } from 'vitest';
import {
  AnchorIssueNotFoundError,
  IssueCannotFollowItselfError,
  IssueNotFoundError,
} from '../../domain/issues.errors.js';
import { IssueTypes } from '../../domain/issue-enums.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { FakeIssueNumberSequence } from '../../testing/fake-issue-number-sequence.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { InMemoryBacklogQuery } from '../../testing/in-memory-backlog.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { CreateIssueUseCase } from './create-issue.use-case.js';
import { GetBacklogUseCase } from './get-backlog.use-case.js';
import { MoveIssueInBacklogUseCase } from './move-issue-in-backlog.use-case.js';

describe('MoveIssueInBacklogUseCase', () => {
  let issues: InMemoryIssueRepository;
  let createIssue: CreateIssueUseCase;
  let getBacklog: GetBacklogUseCase;
  let moveIssue: MoveIssueInBacklogUseCase;
  const ids = new Map<string, string>();

  beforeEach(() => {
    ids.clear();
    issues = new InMemoryIssueRepository();
    createIssue = new CreateIssueUseCase(
      issues,
      new FakeIssueNumberSequence(),
      new ImmediateUnitOfWork(),
      new InMemoryIssueActivityLog(),
      new FixedClock(new Date('2026-12-15T10:00:00Z')),
    );
    getBacklog = new GetBacklogUseCase(new InMemoryBacklogQuery(issues), new FakeBacklogSprints());
    moveIssue = new MoveIssueInBacklogUseCase(issues, new ImmediateUnitOfWork());
  });

  /** Creates issues in order and remembers their ids by key. */
  const seed = async (count: number, projectId = 'project-tkt', prefix = 'TKT') => {
    for (let i = 0; i < count; i += 1) {
      const issue = await createIssue.execute({
        organizationId: 'org-1',
        projectId,
        type: IssueTypes.Task,
        title: `Задача ${i + 1}`,
        storyPoints: null,
        reporterId: 'user-anna',
      });
      ids.set(issue.key(prefix), issue.id);
    }
  };

  const move = (key: string, afterKey: string | null, projectId = 'project-tkt') =>
    moveIssue.execute({
      organizationId: 'org-1',
      projectId,
      issueId: ids.get(key) ?? key,
      afterIssueId: afterKey === null ? null : (ids.get(afterKey) ?? afterKey),
    });

  const order = () =>
    issues
      .inProject('project-tkt')
      .map((issue) => issue.key('TKT'))
      .join(' ');
  const ranks = () =>
    Object.fromEntries(
      issues.inProject('project-tkt').map((issue) => [issue.key('TKT'), issue.rank.toString()]),
    );

  it('moves an issue down after a later one', async () => {
    await seed(4);
    await move('TKT-1', 'TKT-3');
    expect(order()).toBe('TKT-2 TKT-3 TKT-1 TKT-4');
  });

  it('moves an issue up after an earlier one', async () => {
    await seed(4);
    await move('TKT-4', 'TKT-1');
    expect(order()).toBe('TKT-1 TKT-4 TKT-2 TKT-3');
  });

  it('moves an issue to the top when there is no anchor', async () => {
    await seed(3);
    await move('TKT-3', null);
    expect(order()).toBe('TKT-3 TKT-1 TKT-2');
  });

  it('moves an issue to the end after the last issue', async () => {
    await seed(3);
    await move('TKT-1', 'TKT-3');
    expect(order()).toBe('TKT-2 TKT-3 TKT-1');
  });

  it('reads the new order through the backlog', async () => {
    await seed(3);
    await move('TKT-3', null);
    const [section] = await getBacklog.execute({ projectId: 'project-tkt' });
    expect(section?.issues.map((issue) => issue.title)).toEqual([
      'Задача 3',
      'Задача 1',
      'Задача 2',
    ]);
  });

  it('keeps the rank of an issue that already follows the anchor', async () => {
    await seed(3);
    const before = ranks();
    await move('TKT-2', 'TKT-1');
    expect(ranks()).toEqual(before);
  });

  it('keeps the rank of the first issue moved to the top', async () => {
    await seed(3);
    const before = ranks();
    await move('TKT-1', null);
    expect(ranks()).toEqual(before);
  });

  it('keeps the ranks of the other issues', async () => {
    await seed(5);
    const before = ranks();
    await move('TKT-5', 'TKT-1');
    const after = ranks();
    for (const key of ['TKT-1', 'TKT-2', 'TKT-3', 'TKT-4']) expect(after[key]).toBe(before[key]);
    expect(after['TKT-5']! > after['TKT-1']!).toBe(true);
    expect(after['TKT-5']! < after['TKT-2']!).toBe(true);
  });

  it('puts a new issue at the end after a move', async () => {
    await seed(3);
    await move('TKT-3', null);
    await seed(1);
    expect(order()).toBe('TKT-3 TKT-1 TKT-2 TKT-4');
  });

  it('keeps all ranks distinct after fifty moves to the same place', async () => {
    await seed(52);
    for (let i = 52; i > 2; i -= 1) await move(`TKT-${i}`, 'TKT-1');
    const values = Object.values(ranks());
    expect(new Set(values).size).toBe(values.length);
    expect(order().endsWith('TKT-2')).toBe(true);
  });

  it('does not put an issue after itself', async () => {
    await seed(2);
    const before = ranks();
    await expect(move('TKT-1', 'TKT-1')).rejects.toThrow(IssueCannotFollowItselfError);
    expect(ranks()).toEqual(before);
  });

  it('does not find an unknown issue', async () => {
    await seed(2);
    await expect(move('00000000-0000-4000-8000-000000000000', 'TKT-1')).rejects.toThrow(
      IssueNotFoundError,
    );
  });

  it('does not find an issue of another project', async () => {
    await seed(2);
    await seed(1, 'project-web', 'WEB');
    await expect(move('WEB-1', 'TKT-1')).rejects.toThrow(IssueNotFoundError);
  });

  it('does not find an anchor of another project', async () => {
    await seed(2);
    await seed(1, 'project-web', 'WEB');
    const before = ranks();
    await expect(move('TKT-1', 'WEB-1')).rejects.toThrow(AnchorIssueNotFoundError);
    expect(ranks()).toEqual(before);
  });
});
