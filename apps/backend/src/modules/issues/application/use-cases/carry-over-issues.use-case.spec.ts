import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue, type AnIssueOptions } from '../../testing/issue.factory.js';
import { CarryOverIssuesUseCase } from './carry-over-issues.use-case.js';

describe('CarryOverIssuesUseCase', () => {
  let issues: InMemoryIssueRepository;
  let carryOver: CarryOverIssuesUseCase;

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    carryOver = new CarryOverIssuesUseCase(issues, new ImmediateUnitOfWork());
  });

  const seed = async (...options: AnIssueOptions[]) => {
    for (const option of options) await issues.add(anIssue(option));
  };

  /** Numbers of the issues of a section in rank order; `null` is the backlog. */
  const section = (sprintId: string | null) =>
    issues
      .inProject('project-1')
      .filter((issue) => issue.sprintId === sprintId)
      .map((issue) => issue.number);

  it('puts the issues at the top of the backlog in their given order', async () => {
    await seed(
      { number: 4, rank: 'a' },
      { number: 1, rank: 'b', sprintId: 'sprint-1' },
      { number: 2, rank: 'c', sprintId: 'sprint-1' },
      { number: 3, rank: 'd', sprintId: 'sprint-1' },
    );

    await carryOver.execute({
      projectId: 'project-1',
      issueIds: ['issue-2', 'issue-3'],
      sprintId: null,
    });

    expect(section(null)).toEqual([2, 3, 4]);
    expect(section('sprint-1')).toEqual([1]);
  });

  it('puts the issues above the issues that the sprint already has', async () => {
    await seed(
      { number: 4, rank: 'a' },
      { number: 5, rank: 'b', sprintId: 'sprint-2' },
      { number: 2, rank: 'c', sprintId: 'sprint-1' },
      { number: 3, rank: 'd', sprintId: 'sprint-1' },
    );

    await carryOver.execute({
      projectId: 'project-1',
      issueIds: ['issue-2', 'issue-3'],
      sprintId: 'sprint-2',
    });

    expect(section('sprint-2')).toEqual([2, 3, 5]);
    expect(section(null)).toEqual([4]);
  });
});
