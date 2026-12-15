import { describe, expect, it } from 'vitest';
import { IssueStatuses, IssuePriorities, IssueTypes } from '../../domain/issue-enums.js';
import { anIssue } from '../../testing/issue.factory.js';
import { InMemoryBacklogQuery } from '../../testing/in-memory-backlog.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { BacklogSectionKinds } from './backlog-section.js';
import { GetBacklogUseCase } from './get-backlog.use-case.js';

describe('GetBacklogUseCase', () => {
  it('returns one backlog section without issues for a new project', async () => {
    const getBacklog = new GetBacklogUseCase(
      new InMemoryBacklogQuery(new InMemoryIssueRepository()),
    );
    expect(await getBacklog.execute({ projectId: 'project-1' })).toEqual([
      { kind: BacklogSectionKinds.Backlog, issues: [] },
    ]);
  });

  it('lists the issues of the project in the section', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(
      anIssue({ id: 'i1', number: 1, type: IssueTypes.Bug, title: 'Падает вход', storyPoints: 5 }),
    );
    await issues.add(anIssue({ id: 'i2', number: 1, projectId: 'other', rank: 'i00000' }));
    const [section] = await new GetBacklogUseCase(new InMemoryBacklogQuery(issues)).execute({
      projectId: 'project-1',
    });
    expect(section?.issues).toEqual([
      {
        id: 'i1',
        number: 1,
        type: IssueTypes.Bug,
        title: 'Падает вход',
        status: IssueStatuses.Backlog,
        priority: IssuePriorities.Medium,
        storyPoints: 5,
        blocker: null,
      },
    ]);
  });
});
