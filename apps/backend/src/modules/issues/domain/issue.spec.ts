import { describe, expect, it } from 'vitest';
import { anIssue } from '../testing/issue.factory.js';
import { BacklogRank } from './backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from './issue-enums.js';
import { IssueTitle } from './issue-title.js';
import { BlockReason } from './block-reason.js';
import { IssueBlocker } from './issue-blocker.js';
import {
  BlockingIssueNotFoundError,
  EpicCannotBeEstimatedError,
  EpicCannotBeInSprintError,
  EpicCannotHaveEpicError,
  EpicHasChildrenError,
  EpicNotFoundError,
  IssueNotOnBoardError,
  InvalidIssueTitleError,
  InvalidStoryPointsError,
} from './issues.errors.js';
import { Issue } from './issue.js';
import { AcceptanceCriteria } from './acceptance-criteria.js';
import { IssueLabels } from './issue-labels.js';
import { IssueDescription } from './issue-description.js';
import {
  IssueContentChange,
  IssueFields,
  IssueLabelsChange,
  IssueValueChange,
} from './issue-change.js';
import { StoryPoints } from './story-points.js';

const CREATED_AT = new Date('2026-03-02T09:00:00Z');

function createIssue(type: IssueTypes, storyPoints: number | null = null): Issue {
  return Issue.create({
    id: 'issue-1',
    organizationId: 'org-1',
    projectId: 'project-1',
    number: 1,
    type,
    title: IssueTitle.of('Настроить CI'),
    storyPoints: storyPoints === null ? null : StoryPoints.of(storyPoints),
    reporterId: 'user-1',
    rank: BacklogRank.first(),
    createdAt: CREATED_AT,
  });
}

describe('Issue', () => {
  it('starts in the backlog status with medium priority', () => {
    const issue = createIssue(IssueTypes.Task, 3);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.priority).toBe(IssuePriorities.Medium);
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.reporterId).toBe('user-1');
  });

  it.each([IssueTypes.Epic, IssueTypes.Story, IssueTypes.Task, IssueTypes.Bug])(
    'can be created with type %s',
    (type) => {
      expect(createIssue(type).type).toBe(type);
    },
  );

  it('does not accept an estimate for an epic', () => {
    expect(() => createIssue(IssueTypes.Epic, 5)).toThrow(EpicCannotBeEstimatedError);
  });

  it('creates an epic without an estimate', () => {
    expect(createIssue(IssueTypes.Epic).storyPoints).toBeNull();
  });

  it('builds the key from the project key and the number', () => {
    expect(anIssue({ number: 1 }).key('TKT')).toBe('TKT-1');
    expect(anIssue({ number: 12 }).key('WEB')).toBe('WEB-12');
  });
});

describe('Issue rank', () => {
  it('moves to a new rank and keeps every other field', () => {
    const issue = anIssue({ rank: 'i00000', title: 'Настроить CI', storyPoints: 3, number: 7 });
    issue.moveTo(BacklogRank.of('i01000'));
    expect(issue.rank.toString()).toBe('i01000');
    expect(issue.title.value).toBe('Настроить CI');
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.number).toBe(7);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.priority).toBe(IssuePriorities.Medium);
  });
});

describe('IssueTitle', () => {
  it('trims spaces around the title', () => {
    expect(IssueTitle.of('  Настроить CI  ').value).toBe('Настроить CI');
  });

  it('accepts titles of 1 and 255 characters', () => {
    expect(IssueTitle.of('a').value).toBe('a');
    expect(IssueTitle.of('a'.repeat(255)).value).toHaveLength(255);
  });

  it('rejects an empty title and a title of only spaces', () => {
    expect(() => IssueTitle.of('')).toThrow(InvalidIssueTitleError);
    expect(() => IssueTitle.of('   ')).toThrow(InvalidIssueTitleError);
  });

  it('rejects a title of 256 characters', () => {
    expect(() => IssueTitle.of('a'.repeat(256))).toThrow(InvalidIssueTitleError);
  });
});

describe('StoryPoints', () => {
  it.each([1, 2, 3, 5, 8, 13, 21])('accepts %i from the scale', (value) => {
    expect(StoryPoints.of(value).value).toBe(value);
  });

  it.each([0, 4, 34, 2.5])('rejects %s outside the scale', (value) => {
    expect(() => StoryPoints.of(value)).toThrow(InvalidStoryPointsError);
  });
});

const NOW = new Date('2026-03-02T10:00:00Z');
const NO_CHILDREN = { hasChildren: false, now: NOW };

describe('Issue created', () => {
  it('has no description, criteria, assignee, epic or labels', () => {
    const issue = createIssue(IssueTypes.Task, 3);
    expect(issue.description).toBeNull();
    expect(issue.acceptanceCriteria.items).toEqual([]);
    expect(issue.assigneeId).toBeNull();
    expect(issue.epicId).toBeNull();
    expect(issue.labelIds.ids).toEqual([]);
  });
});

describe('Issue changes', () => {
  it('changes only the priority and keeps every other field', () => {
    const issue = anIssue({ title: 'Настроить CI', storyPoints: 3 });
    issue.apply({ priority: IssuePriorities.High }, NO_CHILDREN);
    expect(issue.priority).toBe(IssuePriorities.High);
    expect(issue.title.value).toBe('Настроить CI');
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.type).toBe(IssueTypes.Task);
  });

  it('takes the trimmed title the caller built', () => {
    const issue = anIssue();
    issue.apply({ title: IssueTitle.of('  Настроить CI в GitHub  ') }, NO_CHILDREN);
    expect(issue.title.value).toBe('Настроить CI в GitHub');
  });

  it('moves from backlog to done and then to todo', () => {
    const issue = anIssue({ status: IssueStatuses.Backlog });
    issue.apply({ status: IssueStatuses.Done }, NO_CHILDREN);
    expect(issue.status).toBe(IssueStatuses.Done);
    issue.apply({ status: IssueStatuses.Todo }, NO_CHILDREN);
    expect(issue.status).toBe(IssueStatuses.Todo);
  });

  it('removes the estimate when it is set to null', () => {
    const issue = anIssue({ storyPoints: 3 });
    issue.apply({ storyPoints: null }, NO_CHILDREN);
    expect(issue.storyPoints).toBeNull();
  });

  it('changes description, criteria, assignee, epic and labels', () => {
    const issue = anIssue();
    issue.apply(
      {
        acceptanceCriteria: AcceptanceCriteria.of([{ text: 'Есть тесты', done: true }]),
        assigneeId: 'user-2',
        epic: { id: 'epic-1', type: IssueTypes.Epic },
        labels: IssueLabels.of(['l1']),
      },
      NO_CHILDREN,
    );
    expect(issue.acceptanceCriteria.items).toEqual([{ text: 'Есть тесты', done: true }]);
    expect(issue.assigneeId).toBe('user-2');
    expect(issue.epicId).toBe('epic-1');
    expect(issue.labelIds.ids).toEqual(['l1']);
    issue.apply({ assigneeId: null, epic: null, description: null }, NO_CHILDREN);
    expect(issue.assigneeId).toBeNull();
    expect(issue.epicId).toBeNull();
    expect(issue.description).toBeNull();
  });
});

describe('Issue epic rules', () => {
  it('refuses to become an epic while it has an estimate', () => {
    const issue = anIssue({ type: IssueTypes.Task, storyPoints: 3 });
    expect(() => issue.apply({ type: IssueTypes.Epic }, NO_CHILDREN)).toThrow(
      EpicCannotBeEstimatedError,
    );
  });

  it('becomes an epic when the same change removes the estimate', () => {
    const issue = anIssue({ type: IssueTypes.Task, storyPoints: 3 });
    issue.apply({ type: IssueTypes.Epic, storyPoints: null }, NO_CHILDREN);
    expect(issue.type).toBe(IssueTypes.Epic);
    expect(issue.storyPoints).toBeNull();
  });

  it('refuses an estimate for an epic', () => {
    const epic = anIssue({ type: IssueTypes.Epic });
    expect(() => epic.apply({ storyPoints: StoryPoints.of(5) }, NO_CHILDREN)).toThrow(
      EpicCannotBeEstimatedError,
    );
  });

  it('refuses an epic for an epic', () => {
    const epic = anIssue({ type: IssueTypes.Epic });
    expect(() =>
      epic.apply({ epic: { id: 'epic-2', type: IssueTypes.Epic } }, NO_CHILDREN),
    ).toThrow(EpicCannotHaveEpicError);
  });

  it('refuses to change the type of an epic with child issues', () => {
    const epic = anIssue({ type: IssueTypes.Epic });
    expect(() => epic.apply({ type: IssueTypes.Story }, { hasChildren: true, now: NOW })).toThrow(
      EpicHasChildrenError,
    );
    expect(epic.type).toBe(IssueTypes.Epic);
  });

  it('changes the type of an epic without child issues', () => {
    const epic = anIssue({ type: IssueTypes.Epic });
    epic.apply({ type: IssueTypes.Story }, NO_CHILDREN);
    expect(epic.type).toBe(IssueTypes.Story);
  });

  it('refuses a reference to an issue that is not an epic', () => {
    const issue = anIssue();
    expect(() =>
      issue.apply({ epic: { id: 'story-3', type: IssueTypes.Story } }, NO_CHILDREN),
    ).toThrow(EpicNotFoundError);
  });

  it('keeps its state when a change is refused', () => {
    const issue = anIssue({ type: IssueTypes.Task, storyPoints: 3 });
    expect(() =>
      issue.apply(
        { type: IssueTypes.Epic, priority: IssuePriorities.Urgent, assigneeId: 'user-2' },
        NO_CHILDREN,
      ),
    ).toThrow(EpicCannotBeEstimatedError);
    expect(issue.type).toBe(IssueTypes.Task);
    expect(issue.priority).toBe(IssuePriorities.Medium);
    expect(issue.assigneeId).toBeNull();
    expect(issue.storyPoints?.value).toBe(3);
  });
});

describe('Issue changes list', () => {
  it('reports a priority change with the old and the new value', () => {
    const issue = anIssue({ priority: IssuePriorities.Medium });
    const changes = issue.apply({ priority: IssuePriorities.High }, NO_CHILDREN);
    expect(changes).toEqual([
      new IssueValueChange(IssueFields.Priority, IssuePriorities.Medium, IssuePriorities.High),
    ]);
  });

  it('reports several fields in the fixed order of fields, not in the order of the request', () => {
    const issue = anIssue({ title: 'Старое', status: IssueStatuses.Backlog });
    const changes = issue.apply(
      { status: IssueStatuses.Done, title: IssueTitle.of('Новое') },
      NO_CHILDREN,
    );
    expect(changes).toEqual([
      new IssueValueChange(IssueFields.Title, 'Старое', 'Новое'),
      new IssueValueChange(IssueFields.Status, IssueStatuses.Backlog, IssueStatuses.Done),
    ]);
  });

  it('reports nothing when the priority is the same', () => {
    const issue = anIssue({ priority: IssuePriorities.High });
    expect(issue.apply({ priority: IssuePriorities.High }, NO_CHILDREN)).toEqual([]);
  });

  it('reports type, estimate, assignee and epic changes by value', () => {
    const issue = anIssue({ type: IssueTypes.Task, storyPoints: 3, assigneeId: 'user-2' });
    const changes = issue.apply(
      {
        type: IssueTypes.Bug,
        storyPoints: null,
        assigneeId: null,
        epic: { id: 'epic-1', type: IssueTypes.Epic },
      },
      NO_CHILDREN,
    );
    expect(changes).toEqual([
      new IssueValueChange(IssueFields.Type, IssueTypes.Task, IssueTypes.Bug),
      new IssueValueChange(IssueFields.StoryPoints, 3, null),
      new IssueValueChange(IssueFields.Assignee, 'user-2', null),
      new IssueValueChange(IssueFields.Epic, null, 'epic-1'),
    ]);
  });

  it('does not count the same set of labels in another order as a change', () => {
    const issue = anIssue({ labelIds: ['a', 'b'] });
    expect(issue.apply({ labels: IssueLabels.of(['b', 'a']) }, NO_CHILDREN)).toEqual([]);
  });

  it('reports added and removed labels', () => {
    const issue = anIssue({ labelIds: ['a', 'b'] });
    const changes = issue.apply({ labels: IssueLabels.of(['b', 'c']) }, NO_CHILDREN);
    expect(changes).toEqual([new IssueLabelsChange(['c'], ['a'])]);
  });

  it('reports a new description without its values', () => {
    const issue = anIssue({ description: null });
    const doc = { type: 'doc', content: [] };
    const changes = issue.apply({ description: IssueDescription.of(doc) }, NO_CHILDREN);
    expect(changes).toEqual([new IssueContentChange(IssueFields.Description)]);
  });

  it('reports nothing when the description is the same document', () => {
    const doc = { type: 'doc', content: [] };
    const issue = anIssue({ description: doc });
    expect(issue.apply({ description: IssueDescription.of(doc) }, NO_CHILDREN)).toEqual([]);
  });

  it('reports nothing when the description has the same content with keys in another order', () => {
    const stored = {
      content: [{ content: [{ text: 'x', type: 'text' }], type: 'paragraph' }],
      type: 'doc',
    };
    const sent = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
    };
    const issue = anIssue({ description: stored });
    expect(issue.apply({ description: IssueDescription.of(sent) }, NO_CHILDREN)).toEqual([]);
  });

  it('reports a description with different text even when the keys are in another order', () => {
    const issue = anIssue({ description: { content: [{ text: 'x', type: 'text' }], type: 'doc' } });
    const changes = issue.apply(
      { description: IssueDescription.of({ type: 'doc', content: [{ type: 'text', text: 'y' }] }) },
      NO_CHILDREN,
    );
    expect(changes).toEqual([new IssueContentChange(IssueFields.Description)]);
  });

  it('reports a description whose array items are in another order', () => {
    const a = { type: 'text', text: 'a' };
    const b = { type: 'text', text: 'b' };
    const issue = anIssue({ description: { type: 'doc', content: [a, b] } });
    const changes = issue.apply(
      { description: IssueDescription.of({ type: 'doc', content: [b, a] }) },
      NO_CHILDREN,
    );
    expect(changes).toEqual([new IssueContentChange(IssueFields.Description)]);
  });

  it('reports a checked criterion as a change of the criteria', () => {
    const issue = anIssue({ acceptanceCriteria: [{ text: 'Есть тесты', done: false }] });
    const changes = issue.apply(
      { acceptanceCriteria: AcceptanceCriteria.of([{ text: 'Есть тесты', done: true }]) },
      NO_CHILDREN,
    );
    expect(changes).toEqual([new IssueContentChange(IssueFields.AcceptanceCriteria)]);
  });

  it('throws and reports nothing when an epic rule fails', () => {
    const issue = anIssue({ type: IssueTypes.Task, storyPoints: 3 });
    expect(() => issue.apply({ type: IssueTypes.Epic }, NO_CHILDREN)).toThrow(
      EpicCannotBeEstimatedError,
    );
    expect(issue.type).toBe(IssueTypes.Task);
  });
});

describe('Issue blocker', () => {
  it('is not blocked when created', () => {
    expect(createIssue(IssueTypes.Task).blocker).toBeNull();
  });

  it('is blocked with a reason and no blocking issue', () => {
    const issue = anIssue();
    const changed = issue.block(IssueBlocker.of(BlockReason.of('Ждём доступ'), null));
    expect(changed).toBe(true);
    expect(issue.blocker?.reason.value).toBe('Ждём доступ');
    expect(issue.blocker?.blockingIssueId).toBeNull();
  });

  it('is blocked with a reason and a blocking issue', () => {
    const issue = anIssue({ id: 'issue-1' });
    issue.block(IssueBlocker.of(BlockReason.of('Ждём'), 'issue-2'));
    expect(issue.blocker?.blockingIssueId).toBe('issue-2');
  });

  it('replaces the reason and the blocking issue of a blocked issue', () => {
    const issue = anIssue({ blocker: { reason: 'Старая', blockingIssueId: null } });
    const changed = issue.block(IssueBlocker.of(BlockReason.of('Новая'), 'issue-2'));
    expect(changed).toBe(true);
    expect(issue.blocker?.reason.value).toBe('Новая');
    expect(issue.blocker?.blockingIssueId).toBe('issue-2');
  });

  it('reports no change when blocked again with the same reason and blocking issue', () => {
    const issue = anIssue({ blocker: { reason: 'Ждём', blockingIssueId: 'issue-2' } });
    expect(issue.block(IssueBlocker.of(BlockReason.of('Ждём'), 'issue-2'))).toBe(false);
  });

  it('cannot be blocked by itself', () => {
    const issue = anIssue({ id: 'issue-1' });
    expect(() => issue.block(IssueBlocker.of(BlockReason.of('Ждём'), 'issue-1'))).toThrow(
      BlockingIssueNotFoundError,
    );
    expect(issue.blocker).toBeNull();
  });

  it('clears the blocker when unblocked', () => {
    const issue = anIssue({ blocker: { reason: 'Ждём', blockingIssueId: 'issue-2' } });
    expect(issue.unblock()).toBe(true);
    expect(issue.blocker).toBeNull();
  });

  it('reports no change when unblocking an issue that is not blocked', () => {
    const issue = anIssue();
    expect(issue.unblock()).toBe(false);
    expect(issue.blocker).toBeNull();
  });
});

describe('Issue deletion', () => {
  it('is not deleted when created', () => {
    expect(createIssue(IssueTypes.Task).deletedAt).toBeNull();
  });

  it('keeps the time of the deletion', () => {
    const issue = anIssue();
    const at = new Date('2026-12-15T10:00:00Z');
    issue.delete(at);
    expect(issue.deletedAt).toEqual(at);
  });
});

describe('Issue sprint', () => {
  it('is in no sprint when it is created', () => {
    expect(createIssue(IssueTypes.Task).sprintId).toBeNull();
  });

  it('moves into a sprint and back to the backlog together with its rank', () => {
    const issue = anIssue({ type: IssueTypes.Task });
    issue.placeIn('sprint-1', BacklogRank.of('m'));
    expect(issue.sprintId).toBe('sprint-1');
    expect(issue.rank.toString()).toBe('m');
    issue.placeIn(null, BacklogRank.of('a'));
    expect(issue.sprintId).toBeNull();
    expect(issue.rank.toString()).toBe('a');
  });

  it('does not put an epic into a sprint and leaves the epic as it was', () => {
    const epic = anIssue({ type: IssueTypes.Epic, rank: 'i' });
    expect(() => epic.placeIn('sprint-1', BacklogRank.of('m'))).toThrow(EpicCannotBeInSprintError);
    expect(epic.sprintId).toBeNull();
    expect(epic.rank.toString()).toBe('i');
  });

  it('moves an epic inside the backlog', () => {
    const epic = anIssue({ type: IssueTypes.Epic });
    epic.placeIn(null, BacklogRank.of('a'));
    expect(epic.rank.toString()).toBe('a');
  });

  it('does not change the type of a sprint issue to epic', () => {
    const issue = anIssue({ type: IssueTypes.Task, sprintId: 'sprint-1' });
    expect(() => issue.apply({ type: IssueTypes.Epic }, NO_CHILDREN)).toThrow(
      EpicCannotBeInSprintError,
    );
    expect(issue.type).toBe(IssueTypes.Task);
  });

  it('reports the sprint rule before the estimate rule when both break', () => {
    const issue = anIssue({ type: IssueTypes.Task, sprintId: 'sprint-1', storyPoints: 3 });
    expect(() => issue.apply({ type: IssueTypes.Epic, storyPoints: null }, NO_CHILDREN)).toThrow(
      EpicCannotBeInSprintError,
    );
    expect(issue.storyPoints?.value).toBe(3);
  });
});

describe('Issue completion time', () => {
  const EARLIER = new Date('2026-03-02T10:00:00Z');
  const LATER = new Date('2026-03-02T15:00:00Z');

  it('has no completion time when it is created', () => {
    expect(createIssue(IssueTypes.Task).completedAt).toBeNull();
  });

  it('sets the completion time when the status changes from review to done', () => {
    const issue = anIssue({ status: IssueStatuses.Review });
    issue.apply({ status: IssueStatuses.Done }, { hasChildren: false, now: EARLIER });
    expect(issue.completedAt).toEqual(EARLIER);
  });

  it('clears the completion time when the status leaves done', () => {
    const issue = anIssue({ status: IssueStatuses.Done, completedAt: EARLIER });
    issue.apply({ status: IssueStatuses.InProgress }, { hasChildren: false, now: LATER });
    expect(issue.completedAt).toBeNull();
  });

  it('sets a new completion time when the issue returns to done', () => {
    const issue = anIssue({ status: IssueStatuses.Done, completedAt: EARLIER });
    issue.apply({ status: IssueStatuses.Review }, { hasChildren: false, now: EARLIER });
    issue.apply({ status: IssueStatuses.Done }, { hasChildren: false, now: LATER });
    expect(issue.completedAt).toEqual(LATER);
  });

  it('keeps the completion time when another field of a done issue changes', () => {
    const issue = anIssue({ status: IssueStatuses.Done, completedAt: EARLIER });
    issue.apply({ priority: IssuePriorities.High }, { hasChildren: false, now: LATER });
    expect(issue.completedAt).toEqual(EARLIER);
  });

  it('keeps the completion time when a done issue gets the status done again', () => {
    const issue = anIssue({ status: IssueStatuses.Done, completedAt: EARLIER });
    issue.apply({ status: IssueStatuses.Done }, { hasChildren: false, now: LATER });
    expect(issue.completedAt).toEqual(EARLIER);
  });

  it('does not list the completion time among the changes', () => {
    const issue = anIssue({ status: IssueStatuses.Review });
    const changes = issue.apply({ status: IssueStatuses.Done }, { hasChildren: false, now: LATER });
    expect(changes).toEqual([
      new IssueValueChange(IssueFields.Status, IssueStatuses.Review, IssueStatuses.Done),
    ]);
  });
});

describe('Issue status change time', () => {
  it('is the creation time of a new issue', () => {
    expect(createIssue(IssueTypes.Task).statusChangedAt).toEqual(CREATED_AT);
  });

  const MOVED = new Date('2026-03-02T11:00:00Z');
  const PATCHED = new Date('2026-03-02T12:00:00Z');
  const LATER = new Date('2026-03-02T15:00:00Z');
  const inSprint = () =>
    anIssue({ status: IssueStatuses.Todo, sprintId: 'sprint-1', statusChangedAt: CREATED_AT });

  it('is the time of the last status change, made on the board or in the card', () => {
    const issue = inSprint();

    issue.moveOnBoard(IssueStatuses.InProgress, { activeSprintId: 'sprint-1', now: MOVED });
    expect(issue.statusChangedAt).toEqual(MOVED);

    issue.apply({ status: IssueStatuses.Review }, { hasChildren: false, now: PATCHED });
    expect(issue.statusChangedAt).toEqual(PATCHED);
  });

  it('stays when the issue gets the status it already has', () => {
    const issue = inSprint();

    issue.moveOnBoard(IssueStatuses.Todo, { activeSprintId: 'sprint-1', now: LATER });
    issue.apply({ status: IssueStatuses.Todo }, { hasChildren: false, now: LATER });

    expect(issue.statusChangedAt).toEqual(CREATED_AT);
  });

  it('stays when other fields change, the issue is blocked or it goes to the backlog', () => {
    const issue = inSprint();

    issue.apply(
      { assigneeId: 'user-2', storyPoints: StoryPoints.of(5), priority: IssuePriorities.High },
      { hasChildren: false, now: LATER },
    );
    issue.block(IssueBlocker.of(BlockReason.of('Жду доступ'), null));
    issue.placeIn(null, BacklogRank.first());

    expect(issue.statusChangedAt).toEqual(CREATED_AT);
  });
});

describe('Issue board move', () => {
  const ACTIVE = { activeSprintId: 'sprint-1', now: NOW };

  it('moves a todo issue of the active sprint to in progress with one status change', () => {
    const issue = anIssue({ status: IssueStatuses.Todo, sprintId: 'sprint-1' });
    const changes = issue.moveOnBoard(IssueStatuses.InProgress, ACTIVE);
    expect(issue.status).toBe(IssueStatuses.InProgress);
    expect(changes).toEqual([
      new IssueValueChange(IssueFields.Status, IssueStatuses.Todo, IssueStatuses.InProgress),
    ]);
  });

  it('moves an issue of the active sprint from backlog to todo', () => {
    const issue = anIssue({ status: IssueStatuses.Backlog, sprintId: 'sprint-1' });
    issue.moveOnBoard(IssueStatuses.Todo, ACTIVE);
    expect(issue.status).toBe(IssueStatuses.Todo);
  });

  it('reports no changes when the issue already has the status', () => {
    const issue = anIssue({ status: IssueStatuses.Review, sprintId: 'sprint-1' });
    expect(issue.moveOnBoard(IssueStatuses.Review, ACTIVE)).toEqual([]);
    expect(issue.status).toBe(IssueStatuses.Review);
  });

  it('sets the completion time when the issue moves to done', () => {
    const issue = anIssue({ status: IssueStatuses.Review, sprintId: 'sprint-1' });
    issue.moveOnBoard(IssueStatuses.Done, ACTIVE);
    expect(issue.completedAt).toEqual(NOW);
  });

  it('rejects an issue of the backlog and leaves it unchanged', () => {
    const issue = anIssue({ status: IssueStatuses.Backlog, sprintId: null });
    expect(() => issue.moveOnBoard(IssueStatuses.InProgress, ACTIVE)).toThrow(IssueNotOnBoardError);
    expect(issue.status).toBe(IssueStatuses.Backlog);
  });

  it('rejects an issue of another sprint and leaves it unchanged', () => {
    const issue = anIssue({ status: IssueStatuses.Backlog, sprintId: 'sprint-2' });
    expect(() => issue.moveOnBoard(IssueStatuses.Done, ACTIVE)).toThrow(IssueNotOnBoardError);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.completedAt).toBeNull();
  });

  it('rejects any issue when the project has no active sprint', () => {
    const issue = anIssue({ status: IssueStatuses.Todo, sprintId: 'sprint-1' });
    expect(() => issue.moveOnBoard(IssueStatuses.Done, { activeSprintId: null, now: NOW })).toThrow(
      IssueNotOnBoardError,
    );
    expect(issue.status).toBe(IssueStatuses.Todo);
  });
});

describe('Issue open in a sprint', () => {
  it('is open in the sprint it is in while its status is not done', () => {
    const issue = anIssue({ sprintId: 'sprint-1', status: IssueStatuses.Review });
    expect(issue.isOpenInSprint('sprint-1')).toBe(true);
  });

  it('is not open in a sprint when its status is done', () => {
    const issue = anIssue({ sprintId: 'sprint-1', status: IssueStatuses.Done });
    expect(issue.isOpenInSprint('sprint-1')).toBe(false);
  });

  it('is not open in a sprint it is not in', () => {
    expect(anIssue({ sprintId: 'sprint-2' }).isOpenInSprint('sprint-1')).toBe(false);
    expect(anIssue({ sprintId: null }).isOpenInSprint('sprint-1')).toBe(false);
  });
});

describe('Issue blocked if free', () => {
  const reason = BlockReason.of('Жду доступ');

  it('blocks a free issue with the reason and no blocking issue', () => {
    const issue = anIssue();

    expect(issue.blockIfFree(reason)).toBe(true);
    expect(issue.blocker?.reason.value).toBe('Жду доступ');
    expect(issue.blocker?.blockingIssueId).toBeNull();
  });

  it('keeps the reason and the blocking issue of a blocked issue', () => {
    const issue = anIssue({ blocker: { reason: 'Нужны ключи', blockingIssueId: 'issue-5' } });

    expect(issue.blockIfFree(reason)).toBe(false);
    expect(issue.blocker?.reason.value).toBe('Нужны ключи');
    expect(issue.blocker?.blockingIssueId).toBe('issue-5');
  });
});
