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
        assigneeId: null,
        epicId: null,
        labelIds: [],
        ready: false,
      },
    ]);
  });

  it('shows the assignee, the epic and the labels of an issue', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'e1', number: 1, type: IssueTypes.Epic, rank: 'i00000' }));
    await issues.add(
      anIssue({
        id: 'i2',
        number: 2,
        rank: 'i00001',
        assigneeId: 'user-vera',
        epicId: 'e1',
        labelIds: ['label-a', 'label-b'],
      }),
    );
    const [section] = await new GetBacklogUseCase(new InMemoryBacklogQuery(issues)).execute({
      projectId: 'project-1',
    });
    expect(section?.issues[1]).toMatchObject({
      assigneeId: 'user-vera',
      epicId: 'e1',
      labelIds: ['label-a', 'label-b'],
    });
  });

  it('marks an issue with an estimate, a description and a criterion as ready', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(
      anIssue({
        id: 'i1',
        storyPoints: 3,
        description: { type: 'doc', content: [{ type: 'paragraph' }] },
        acceptanceCriteria: [{ text: 'Works', done: false }],
      }),
    );
    const [section] = await new GetBacklogUseCase(new InMemoryBacklogQuery(issues)).execute({
      projectId: 'project-1',
    });
    expect(section?.issues[0]?.ready).toBe(true);
    expect(section?.issues[0]).not.toHaveProperty('hasDescription');
    expect(section?.issues[0]).not.toHaveProperty('acceptanceCriteriaCount');
  });

  it('does not mark an epic as ready', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(
      anIssue({
        id: 'e1',
        type: IssueTypes.Epic,
        description: { type: 'doc', content: [{ type: 'paragraph' }] },
        acceptanceCriteria: [{ text: 'Works', done: false }],
      }),
    );
    const [section] = await new GetBacklogUseCase(new InMemoryBacklogQuery(issues)).execute({
      projectId: 'project-1',
    });
    expect(section?.issues[0]?.ready).toBe(false);
  });
});
