import { describe, expect, it } from 'vitest';
import { IssueStatuses, IssuePriorities, IssueTypes } from '../../domain/issue-enums.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { anIssue } from '../../testing/issue.factory.js';
import { InMemoryBacklogQuery } from '../../testing/in-memory-backlog.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { BacklogSectionKinds } from './backlog-section.js';
import { GetBacklogUseCase } from './get-backlog.use-case.js';

describe('GetBacklogUseCase', () => {
  it('returns one backlog section without issues for a new project', async () => {
    const getBacklog = new GetBacklogUseCase(
      new InMemoryBacklogQuery(new InMemoryIssueRepository()),
      new FakeBacklogSprints(),
    );
    expect((await getBacklog.execute({ projectId: 'project-1' })).sections).toEqual([
      { kind: BacklogSectionKinds.Backlog, issues: [] },
    ]);
  });

  it('lists the issues of the project in the section', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(
      anIssue({ id: 'i1', number: 1, type: IssueTypes.Bug, title: 'Падает вход', storyPoints: 5 }),
    );
    await issues.add(anIssue({ id: 'i2', number: 1, projectId: 'other', rank: 'i00000' }));
    const {
      sections: [section],
    } = await new GetBacklogUseCase(
      new InMemoryBacklogQuery(issues),
      new FakeBacklogSprints(),
    ).execute({ projectId: 'project-1' });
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
    const {
      sections: [section],
    } = await new GetBacklogUseCase(
      new InMemoryBacklogQuery(issues),
      new FakeBacklogSprints(),
    ).execute({ projectId: 'project-1' });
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
    const {
      sections: [section],
    } = await new GetBacklogUseCase(
      new InMemoryBacklogQuery(issues),
      new FakeBacklogSprints(),
    ).execute({ projectId: 'project-1' });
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
    const {
      sections: [section],
    } = await new GetBacklogUseCase(
      new InMemoryBacklogQuery(issues),
      new FakeBacklogSprints(),
    ).execute({ projectId: 'project-1' });
    expect(section?.issues[0]?.ready).toBe(false);
  });

  it('puts the planned sprints before the backlog section in the order of the port', async () => {
    const sprints = new FakeBacklogSprints();
    const sprint2 = {
      id: 's2',
      number: 2,
      name: 'Спринт 2',
      status: 'planned',
      goal: null,
      committedPoints: null,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    };
    const sprint1 = {
      id: 's1',
      number: 1,
      name: 'Спринт 1',
      status: 'planned',
      goal: null,
      committedPoints: null,
      startDate: '2027-01-18',
      endDate: '2027-01-31',
    };
    sprints.add('project-1', sprint2, sprint1);
    sprints.add('other', { ...sprint1, id: 's3' });
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'i1', number: 1 }));
    const { sections } = await new GetBacklogUseCase(
      new InMemoryBacklogQuery(issues),
      sprints,
    ).execute({ projectId: 'project-1' });
    expect(sections.map((section) => section.kind)).toEqual([
      BacklogSectionKinds.Sprint,
      BacklogSectionKinds.Sprint,
      BacklogSectionKinds.Backlog,
    ]);
    expect(sections[0]).toEqual({ kind: BacklogSectionKinds.Sprint, sprint: sprint2, issues: [] });
    expect(sections[1]).toEqual({ kind: BacklogSectionKinds.Sprint, sprint: sprint1, issues: [] });
    expect(sections[2]?.issues.map((issue) => issue.id)).toEqual(['i1']);
  });

  describe('sprint sections', () => {
    const sprint1 = {
      id: 's1',
      number: 1,
      name: 'Спринт 1',
      status: 'planned',
      goal: null,
      committedPoints: null,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    };

    it('lists the issues of a sprint in its section in rank order', async () => {
      const sprints = new FakeBacklogSprints();
      sprints.add('project-1', sprint1);
      const issues = new InMemoryIssueRepository();
      await issues.add(anIssue({ id: 'i1', number: 1, rank: 'i00002', sprintId: 's1' }));
      await issues.add(anIssue({ id: 'i2', number: 2, rank: 'i00003' }));
      await issues.add(anIssue({ id: 'i3', number: 3, rank: 'i00001', sprintId: 's1' }));
      const { sections } = await new GetBacklogUseCase(
        new InMemoryBacklogQuery(issues),
        sprints,
      ).execute({ projectId: 'project-1' });
      expect(sections[0]?.issues.map((issue) => issue.id)).toEqual(['i3', 'i1']);
      expect(sections[1]?.issues.map((issue) => issue.id)).toEqual(['i2']);
      expect(sections[0]?.issues[0]).not.toHaveProperty('sprintId');
    });

    it('leaves out the issues of a sprint that is not planned', async () => {
      const sprints = new FakeBacklogSprints();
      sprints.add('project-1', { ...sprint1, status: 'completed' });
      const issues = new InMemoryIssueRepository();
      await issues.add(anIssue({ id: 'i1', number: 1, rank: 'i00001', sprintId: 's1' }));
      await issues.add(anIssue({ id: 'i2', number: 2, rank: 'i00002' }));
      const { sections } = await new GetBacklogUseCase(
        new InMemoryBacklogQuery(issues),
        sprints,
      ).execute({ projectId: 'project-1' });
      expect(sections.map((section) => section.kind)).toEqual([BacklogSectionKinds.Backlog]);
      expect(sections[0]?.issues.map((issue) => issue.id)).toEqual(['i2']);
    });

    it('puts the active sprint section with its issues before the planned ones', async () => {
      const sprints = new FakeBacklogSprints();
      sprints.add(
        'project-1',
        { ...sprint1, id: 's2', number: 2, name: 'Спринт 2' },
        {
          ...sprint1,
          status: 'active',
          goal: 'Запустить вход',
          committedPoints: 8,
          startDate: '2027-01-05',
        },
      );
      const issues = new InMemoryIssueRepository();
      await issues.add(anIssue({ id: 'i1', number: 1, rank: 'i00001', sprintId: 's2' }));
      await issues.add(anIssue({ id: 'i2', number: 2, rank: 'i00002', sprintId: 's1' }));
      await issues.add(anIssue({ id: 'i3', number: 3, rank: 'i00003' }));
      const { sections } = await new GetBacklogUseCase(
        new InMemoryBacklogQuery(issues),
        sprints,
      ).execute({ projectId: 'project-1' });
      expect(sections.map((section) => section.kind)).toEqual([
        BacklogSectionKinds.Sprint,
        BacklogSectionKinds.Sprint,
        BacklogSectionKinds.Backlog,
      ]);
      expect(sections[0]).toMatchObject({
        sprint: {
          id: 's1',
          status: 'active',
          goal: 'Запустить вход',
          committedPoints: 8,
          startDate: '2027-01-05',
        },
      });
      expect(sections[0]?.issues.map((issue) => issue.id)).toEqual(['i2']);
      expect(sections[1]?.issues.map((issue) => issue.id)).toEqual(['i1']);
    });

    it('returns the velocity of the project and its number of sprints from the port', async () => {
      const sprints = new FakeBacklogSprints();
      sprints.setVelocity('project-1', { average: 20, sprintCount: 2 });
      const getBacklog = new GetBacklogUseCase(
        new InMemoryBacklogQuery(new InMemoryIssueRepository()),
        sprints,
      );
      expect(await getBacklog.execute({ projectId: 'project-1' })).toMatchObject({
        velocity: 20,
        velocitySprints: 2,
      });
      expect(await getBacklog.execute({ projectId: 'other' })).toMatchObject({
        velocity: null,
        velocitySprints: 0,
      });
    });
  });
});
