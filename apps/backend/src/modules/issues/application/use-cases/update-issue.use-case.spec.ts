import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import {
  AssigneeNotEligibleError,
  EpicCannotBeEstimatedError,
  EpicCannotBeInSprintError,
  EpicHasChildrenError,
  EpicNotFoundError,
  IssueNotFoundError,
  LabelNotFoundError,
} from '../../domain/issues.errors.js';
import { IssueFields } from '../../domain/issue-change.js';
import {
  IssueEventContentChange,
  IssueEventEpicChange,
  IssueEventLabelsChange,
  IssueEventValueChange,
  IssueUpdatedEvent,
} from '../../domain/issue-event.js';
import { Label } from '../../domain/label.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { FakeSprintScope } from '../../testing/fake-sprint-scope.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { FakeAssigneePolicy } from '../../testing/fake-assignee-policy.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemoryLabelRepository } from '../../testing/in-memory-label.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { UpdateIssueUseCase, type UpdateIssueCommand } from './update-issue.use-case.js';

describe('UpdateIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let labels: InMemoryLabelRepository;
  let policy: FakeAssigneePolicy;
  let activity: InMemoryIssueActivityLog;
  let sprints: FakeBacklogSprints;
  let scope: FakeSprintScope;
  const now = new Date('2026-12-15T10:00:00Z');
  let updateIssue: UpdateIssueUseCase;
  let reported: IssueAction[];

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    labels = new InMemoryLabelRepository();
    policy = new FakeAssigneePolicy();
    activity = new InMemoryIssueActivityLog();
    sprints = new FakeBacklogSprints();
    scope = new FakeSprintScope();
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    updateIssue = new UpdateIssueUseCase(
      issues,
      new FakeProjectLock(),
      labels,
      policy,
      sprints,
      scope,
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const update = (changes: UpdateIssueCommand['changes'], ref = 'TKT-1') =>
    updateIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      actorUserId: 'user-anna',
      changes,
    });

  const storedIssue = async (number = 1) => {
    const issue = await issues.findByRefForUpdate('project-1', new IssueRefByNumber(number));
    return issue!;
  };

  it('sets the completion time to the time of the request when the status changes to done', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Review }));

    await update({ status: IssueStatuses.Done });

    expect((await storedIssue()).completedAt).toEqual(now);
  });

  it('clears the completion time when the status changes from done to todo', async () => {
    await issues.add(
      anIssue({ status: IssueStatuses.Done, completedAt: new Date('2026-12-14T09:00:00Z') }),
    );

    await update({ status: IssueStatuses.Todo });

    expect((await storedIssue()).completedAt).toBeNull();
  });

  it('keeps the completion time when the priority of a done issue changes', async () => {
    const completedAt = new Date('2026-12-14T09:00:00Z');
    await issues.add(anIssue({ status: IssueStatuses.Done, completedAt }));

    await update({ priority: IssuePriorities.High });

    expect((await storedIssue()).completedAt).toEqual(completedAt);
  });

  it('changes the priority and leaves the other fields as they were', async () => {
    await issues.add(
      anIssue({ title: 'Настроить CI', storyPoints: 3, priority: IssuePriorities.Medium }),
    );

    await update({ priority: IssuePriorities.Urgent });

    const issue = await storedIssue();
    expect(issue.priority).toBe(IssuePriorities.Urgent);
    expect(issue.title.value).toBe('Настроить CI');
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.assigneeId).toBeNull();
  });

  it('finds the issue by its UUID as well', async () => {
    await issues.add(anIssue({ id: '0198a7a0-0000-7000-8000-000000000001' }));

    await update({ priority: IssuePriorities.Low }, '0198a7a0-0000-7000-8000-000000000001');

    expect((await storedIssue()).priority).toBe(IssuePriorities.Low);
  });

  it('assigns a user that the policy accepts', async () => {
    await issues.add(anIssue());
    policy.allow('user-vera');

    await update({ assigneeId: 'user-vera' });

    expect((await storedIssue()).assigneeId).toBe('user-vera');
  });

  it('refuses an assignee that the policy rejects and keeps the issue', async () => {
    await issues.add(anIssue());

    await expect(update({ assigneeId: 'user-dina', title: 'Другое' })).rejects.toBeInstanceOf(
      AssigneeNotEligibleError,
    );

    const issue = await storedIssue();
    expect(issue.assigneeId).toBeNull();
    expect(issue.title.value).toBe('Настроить CI');
  });

  it('clears the assignee without asking the policy', async () => {
    await issues.add(anIssue({ assigneeId: 'user-vera' }));

    await update({ assigneeId: null });

    expect((await storedIssue()).assigneeId).toBeNull();
  });

  it('refuses a missing issue', async () => {
    await expect(update({ priority: IssuePriorities.Low }, 'TKT-9')).rejects.toBeInstanceOf(
      IssueNotFoundError,
    );
  });

  it('refuses an address that is not a key of this project', async () => {
    await issues.add(anIssue());

    await expect(update({ priority: IssuePriorities.Low }, 'WEB-1')).rejects.toBeInstanceOf(
      IssueNotFoundError,
    );
  });

  it('refuses an issue of another project as the epic', async () => {
    await issues.add(anIssue());
    await issues.add(
      anIssue({ number: 1, projectId: 'project-2', type: IssueTypes.Epic, id: 'epic-x' }),
    );

    await expect(update({ epicId: 'epic-x' })).rejects.toBeInstanceOf(EpicNotFoundError);
    expect((await storedIssue()).epicId).toBeNull();
  });

  it('refuses a missing issue as the epic', async () => {
    await issues.add(anIssue());

    await expect(update({ epicId: 'nope' })).rejects.toBeInstanceOf(EpicNotFoundError);
  });

  it('refuses a story as the epic', async () => {
    await issues.add(anIssue());
    await issues.add(anIssue({ number: 2, type: IssueTypes.Story }));

    await expect(update({ epicId: 'issue-2' })).rejects.toBeInstanceOf(EpicNotFoundError);
  });

  it('links an issue to an epic and unlinks it', async () => {
    await issues.add(anIssue());
    await issues.add(anIssue({ number: 2, type: IssueTypes.Epic }));

    await update({ epicId: 'issue-2' });
    expect((await storedIssue()).epicId).toBe('issue-2');

    await update({ epicId: null });
    expect((await storedIssue()).epicId).toBeNull();
  });

  it('refuses a label of another project and keeps the labels', async () => {
    await issues.add(anIssue({ labelIds: ['label-a'] }));
    await labels.add(
      Label.create({
        id: 'label-b',
        organizationId: 'org-1',
        projectId: 'project-2',
        name: 'b',
        existingCount: 0,
      }),
    );

    await expect(update({ labelIds: ['label-b'] })).rejects.toBeInstanceOf(LabelNotFoundError);

    expect((await storedIssue()).labelIds.ids).toEqual(['label-a']);
  });

  it('sets the labels of the project and clears them', async () => {
    await issues.add(anIssue());
    await labels.add(
      Label.create({
        id: 'label-a',
        organizationId: 'org-1',
        projectId: 'project-1',
        name: 'a',
        existingCount: 0,
      }),
    );

    await update({ labelIds: ['label-a', 'label-a'] });
    expect((await storedIssue()).labelIds.ids).toEqual(['label-a']);

    await update({ labelIds: [] });
    expect((await storedIssue()).labelIds.ids).toEqual([]);
  });

  it('refuses to change the type of an epic with child issues', async () => {
    await issues.add(anIssue({ type: IssueTypes.Epic }));
    await issues.add(anIssue({ number: 2, epicId: 'issue-1' }));

    await expect(update({ type: IssueTypes.Task })).rejects.toBeInstanceOf(EpicHasChildrenError);

    expect((await storedIssue()).type).toBe(IssueTypes.Epic);
  });

  it('changes the type of an epic without child issues', async () => {
    await issues.add(anIssue({ type: IssueTypes.Epic }));

    await update({ type: IssueTypes.Task });

    expect((await storedIssue()).type).toBe(IssueTypes.Task);
  });

  it('sets the title, estimate, description and criteria through their value objects', async () => {
    await issues.add(anIssue());

    await update({
      title: '  Новое  ',
      storyPoints: 5,
      description: { type: 'doc', content: [] },
      acceptanceCriteria: [{ text: ' Готово ', done: true }],
    });

    const issue = await storedIssue();
    expect(issue.title.value).toBe('Новое');
    expect(issue.storyPoints?.value).toBe(5);
    expect(issue.description?.doc).toEqual({ type: 'doc', content: [] });
    expect(issue.acceptanceCriteria.items).toEqual([{ text: 'Готово', done: true }]);
  });

  describe('history events', () => {
    const changes = () =>
      activity.all().map((event) => {
        expect(event).toBeInstanceOf(IssueUpdatedEvent);
        return (event as IssueUpdatedEvent).change;
      });
    const aLabel = (id: string, name: string) =>
      Label.create({ id, organizationId: 'org-1', projectId: 'project-1', name, existingCount: 0 });

    it('records a priority change with the author, the time and the issue', async () => {
      await issues.add(anIssue({ id: 'issue-1', priority: IssuePriorities.Medium }));

      await update({ priority: IssuePriorities.High });

      expect(activity.all()).toHaveLength(1);
      expect(activity.all()[0]).toMatchObject({
        issueId: 'issue-1',
        organizationId: 'org-1',
        projectId: 'project-1',
        actorId: 'user-anna',
        occurredAt: now,
      });
      expect(changes()).toEqual([
        new IssueEventValueChange(IssueFields.Priority, 'medium', 'high'),
      ]);
    });

    it('records one event for each changed field in the order of fields', async () => {
      await issues.add(anIssue({ title: 'Старое' }));

      await update({ priority: IssuePriorities.High, title: 'Новое' });

      expect(changes()).toEqual([
        new IssueEventValueChange(IssueFields.Title, 'Старое', 'Новое'),
        new IssueEventValueChange(IssueFields.Priority, 'medium', 'high'),
      ]);
      expect(new Set(activity.all().map((event) => event.occurredAt)).size).toBe(1);
      const ids = activity.all().map((event) => event.id);
      expect(ids).toEqual(ids.toSorted());
    });

    it('records no event when the value is the same', async () => {
      await issues.add(anIssue({ priority: IssuePriorities.High }));

      await update({ priority: IssuePriorities.High });

      expect(activity.all()).toEqual([]);
    });

    it('records the previous and the new assignee as ids', async () => {
      await issues.add(anIssue({ assigneeId: 'user-vera' }));
      policy.allow('user-gleb');

      await update({ assigneeId: 'user-gleb' });

      expect(changes()).toEqual([
        new IssueEventValueChange(IssueFields.Assignee, 'user-vera', 'user-gleb'),
      ]);
    });

    it('records the previous and the new epic as snapshots of id, key and title', async () => {
      await issues.add(anIssue({ number: 1, epicId: 'epic-1' }));
      await issues.add(
        anIssue({ id: 'epic-1', number: 2, type: IssueTypes.Epic, title: 'Онбординг' }),
      );
      await issues.add(
        anIssue({ id: 'epic-2', number: 3, type: IssueTypes.Epic, title: 'Платежи' }),
      );

      await update({ epicId: 'epic-2' });

      expect(changes()).toEqual([
        new IssueEventEpicChange(
          { id: 'epic-1', key: 'TKT-2', title: 'Онбординг' },
          { id: 'epic-2', key: 'TKT-3', title: 'Платежи' },
        ),
      ]);
    });

    it('records added and removed labels as snapshots of id, name and color', async () => {
      await issues.add(anIssue({ labelIds: ['label-a'] }));
      await labels.add(aLabel('label-a', 'a'));
      await labels.add(aLabel('label-b', 'b'));

      await update({ labelIds: ['label-b'] });

      expect(changes()).toEqual([
        new IssueEventLabelsChange(
          [{ id: 'label-b', name: 'b', color: 'violet' }],
          [{ id: 'label-a', name: 'a', color: 'violet' }],
        ),
      ]);
    });

    it('records a new description and a checked criterion without their values', async () => {
      await issues.add(anIssue({ acceptanceCriteria: [{ text: 'Есть тесты', done: false }] }));

      await update({
        description: { type: 'doc', content: [] },
        acceptanceCriteria: [{ text: 'Есть тесты', done: true }],
      });

      expect(changes()).toEqual([
        new IssueEventContentChange(IssueFields.Description),
        new IssueEventContentChange(IssueFields.AcceptanceCriteria),
      ]);
    });

    it('records nothing when the epic rule refuses the change', async () => {
      await issues.add(anIssue({ storyPoints: 3 }));

      await expect(
        update({ priority: IssuePriorities.High, type: IssueTypes.Epic }),
      ).rejects.toThrow(EpicCannotBeEstimatedError);

      expect(activity.all()).toEqual([]);
    });
  });

  describe('estimate in a sprint', () => {
    const addSprint = (status: string) =>
      sprints.add('project-1', {
        id: 'sprint-1',
        number: 1,
        name: 'Sprint 1',
        status,
        goal: null,
        committedPoints: null,
        startDate: '2026-12-01',
        endDate: '2026-12-14',
      });

    it('records a raised estimate in the scope of an active sprint', async () => {
      addSprint('active');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await update({ storyPoints: 5 });

      expect(scope.estimateChanges).toEqual([
        {
          organizationId: 'org-1',
          projectId: 'project-1',
          sprintId: 'sprint-1',
          issueId: 'issue-1',
          actorUserId: 'user-anna',
          at: now,
          from: 3,
          to: 5,
        },
      ]);
    });

    it('records a cleared estimate', async () => {
      addSprint('active');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await update({ storyPoints: null });

      expect(scope.estimateChanges).toMatchObject([{ from: 3, to: null }]);
    });

    it('records nothing when the estimate stays the same', async () => {
      addSprint('active');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await update({ storyPoints: 3 });

      expect(scope.estimateChanges).toEqual([]);
    });

    it('records nothing when another field changes', async () => {
      addSprint('active');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await update({ priority: IssuePriorities.High });

      expect(scope.estimateChanges).toEqual([]);
    });

    it('records nothing when the same request is rejected', async () => {
      addSprint('active');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await expect(update({ storyPoints: null, type: IssueTypes.Epic })).rejects.toThrow(
        EpicCannotBeInSprintError,
      );

      expect(scope.estimateChanges).toEqual([]);
    });

    it('records nothing for a backlog issue', async () => {
      await issues.add(anIssue({ storyPoints: 3 }));

      await update({ storyPoints: 5 });

      expect(scope.estimateChanges).toEqual([]);
    });

    it('records nothing for an issue of a planned sprint', async () => {
      addSprint('planned');
      await issues.add(anIssue({ storyPoints: 3, sprintId: 'sprint-1' }));

      await update({ storyPoints: 5 });

      expect(scope.estimateChanges).toEqual([]);
    });
  });

  describe('return from done in a completed sprint', () => {
    const addSprint = (status: string) =>
      sprints.add('project-1', {
        id: 'sprint-1',
        number: 1,
        name: 'Sprint 1',
        status,
        goal: null,
        committedPoints: null,
        startDate: '2026-12-01',
        endDate: '2026-12-14',
      });

    const seed = async (sprintStatus: string) => {
      addSprint(sprintStatus);
      await issues.add(anIssue({ number: 4, rank: 'b' }));
      await issues.add(
        anIssue({ number: 1, rank: 'c', status: IssueStatuses.Done, sprintId: 'sprint-1' }),
      );
    };

    /** Keys in rank order with the sprint of each issue. */
    const placements = () =>
      issues.inProject('project-1').map((issue) => [issue.number, issue.sprintId]);

    it('puts the issue at the top of the backlog', async () => {
      await seed('completed');

      await update({ status: IssueStatuses.InProgress });

      expect(placements()).toEqual([
        [1, null],
        [4, null],
      ]);
    });

    it('locks the backlog before the epic row and the issue row', async () => {
      await seed('completed');
      await issues.add(anIssue({ number: 9, type: IssueTypes.Epic }));
      const calls: string[] = [];
      for (const method of ['lockBacklog', 'findEpicForShare', 'findByRefForUpdate'] as const) {
        const original = (issues[method] as (...args: unknown[]) => Promise<never>).bind(issues);
        vi.spyOn(issues, method).mockImplementation((...args: unknown[]) => {
          calls.push(method);
          return original(...args);
        });
      }

      await update({ status: IssueStatuses.Todo, epicId: 'issue-9' });

      expect(calls.slice(0, 3)).toEqual(['lockBacklog', 'findEpicForShare', 'findByRefForUpdate']);
    });

    it.each([
      ['the priority changes', { priority: IssuePriorities.High }],
      ['the status stays done', { status: IssueStatuses.Done }],
    ])('keeps the issue in the sprint when %s', async (_name, changes) => {
      await seed('completed');
      const lock = vi.spyOn(issues, 'lockBacklog');

      await update(changes);

      expect(placements()).toEqual([
        [4, null],
        [1, 'sprint-1'],
      ]);
      expect(lock).not.toHaveBeenCalled();
    });

    it('keeps the issue in an active sprint', async () => {
      await seed('active');

      await update({ status: IssueStatuses.Review });

      expect(placements()).toEqual([
        [4, null],
        [1, 'sprint-1'],
      ]);
    });
  });

  describe('the reported action', () => {
    const changed = (fields: object) => ({
      kind: 'issueChanged',
      organizationId: 'org-1',
      projectId: 'project-1',
      issueId: 'issue-1',
      actorUserId: 'user-anna',
      occurredAt: now,
      sprintId: null,
      ...fields,
    });

    it('reports a new assignee', async () => {
      policy.allow('vera');
      await issues.add(anIssue({ assigneeId: 'boris' }));

      await update({ assigneeId: 'vera' });

      expect(reported).toEqual([
        changed({ assigneeId: 'vera', assigned: true, statusChange: null }),
      ]);
    });

    it('reports a status change with the current assignee', async () => {
      await issues.add(anIssue({ status: IssueStatuses.Todo, assigneeId: 'vera' }));

      await update({ status: IssueStatuses.Review });

      expect(reported).toEqual([
        changed({
          assigneeId: 'vera',
          assigned: false,
          statusChange: { from: 'todo', to: 'review' },
        }),
      ]);
    });

    it('reports an assignment and a status change of one request as one action', async () => {
      policy.allow('vera');
      await issues.add(anIssue({ status: IssueStatuses.Todo, assigneeId: 'boris' }));

      await update({ assigneeId: 'vera', status: IssueStatuses.InProgress });

      expect(reported).toEqual([
        changed({
          assigneeId: 'vera',
          assigned: true,
          statusChange: { from: 'todo', to: 'in_progress' },
        }),
      ]);
    });

    it('reports nothing when the status and the assignee stay as they are', async () => {
      policy.allow('vera');
      await issues.add(anIssue({ status: IssueStatuses.Todo, assigneeId: 'vera' }));

      await update({ status: IssueStatuses.Todo, assigneeId: 'vera' });

      expect(reported).toEqual([]);
    });

    it('reports a cleared assignee with the sprint of the issue', async () => {
      await issues.add(anIssue({ assigneeId: 'vera', sprintId: 'sprint-1' }));

      await update({ assigneeId: null });

      expect(reported).toEqual([
        changed({ sprintId: 'sprint-1', assigneeId: null, assigned: false, statusChange: null }),
      ]);
    });

    it.each([
      ['the estimate', { storyPoints: 8 }],
      ['the title', { title: 'Описать API входа' }],
    ])('reports a change of %s with the sprint of the issue', async (_name, changes) => {
      await issues.add(anIssue({ assigneeId: 'vera', storyPoints: 5, sprintId: 'sprint-1' }));

      await update(changes);

      expect(reported).toEqual([
        changed({ sprintId: 'sprint-1', assigneeId: 'vera', assigned: false, statusChange: null }),
      ]);
    });

    it('reports nothing when only the description changes', async () => {
      await issues.add(anIssue({ sprintId: 'sprint-1' }));

      await update({ description: { type: 'doc', content: [] } });

      expect(reported).toEqual([]);
    });

    it('reports nothing when only another field changes', async () => {
      await issues.add(anIssue({ assigneeId: 'vera' }));

      await update({ priority: IssuePriorities.High });

      expect(reported).toEqual([]);
    });
  });
});
