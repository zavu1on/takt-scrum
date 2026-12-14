import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { IssuePriorities, IssueTypes } from '../../domain/issue-enums.js';
import {
  AssigneeNotEligibleError,
  EpicHasChildrenError,
  EpicNotFoundError,
  IssueNotFoundError,
  LabelNotFoundError,
} from '../../domain/issues.errors.js';
import { Label } from '../../domain/label.js';
import { FakeAssigneePolicy } from '../../testing/fake-assignee-policy.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemoryLabelRepository } from '../../testing/in-memory-label.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { UpdateIssueUseCase, type UpdateIssueCommand } from './update-issue.use-case.js';

describe('UpdateIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let labels: InMemoryLabelRepository;
  let policy: FakeAssigneePolicy;
  let updateIssue: UpdateIssueUseCase;

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    labels = new InMemoryLabelRepository();
    policy = new FakeAssigneePolicy();
    updateIssue = new UpdateIssueUseCase(issues, labels, policy, new ImmediateUnitOfWork());
  });

  const update = (changes: UpdateIssueCommand['changes'], ref = 'TKT-1') =>
    updateIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      changes,
    });

  const storedIssue = async (number = 1) => {
    const issue = await issues.findByRefForUpdate('project-1', new IssueRefByNumber(number));
    return issue!;
  };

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
});
