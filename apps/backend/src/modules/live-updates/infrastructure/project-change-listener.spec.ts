import { describe, expect, it } from 'vitest';
import type { IssueAction } from '../../issues/application/issue-action-handlers.js';
import { ImmediateUnitOfWork } from '../../issues/testing/immediate-unit-of-work.js';
import type { ProjectChangeKinds } from '../application/ports/project-changes.js';
import { InMemoryProjectChanges } from './in-memory-project-changes.js';
import { ProjectChangeListener } from './project-change-listener.js';

const ACTION = {
  organizationId: 'org-1',
  projectId: 'project-tkt',
  issueId: 'issue-1',
  actorUserId: 'anna',
  occurredAt: new Date('2027-01-11T07:00:00Z'),
};

const CHANGE = {
  ...ACTION,
  kind: 'issueChanged',
  sprintId: 'sprint-1',
  assigneeId: null,
  assigned: false,
  statusChange: null,
} as const;

const COMMENT = { ...ACTION, commentId: 'comment-1' };

/** One subscriber of `TKT` that keeps what it receives. */
function setUp() {
  const changes = new InMemoryProjectChanges();
  const received: ProjectChangeKinds[] = [];
  changes.subscribe(ACTION.projectId, { changed: (kind) => received.push(kind), ended: () => {} });
  const listener = new ProjectChangeListener(new ImmediateUnitOfWork(), changes);
  return { changes, listener, received };
}

describe('ProjectChangeListener', () => {
  const actions: [string, IssueAction, string[]][] = [
    ['a change of an issue of a sprint', CHANGE, ['board']],
    ['a change of an issue of the backlog', { ...CHANGE, sprintId: null }, []],
    [
      'a change of a block in a sprint',
      { ...ACTION, kind: 'issueBlockChanged', sprintId: 'sprint-1' },
      ['board'],
    ],
    [
      'a change of a block in the backlog',
      { ...ACTION, kind: 'issueBlockChanged', sprintId: null },
      [],
    ],
    [
      'a deletion from a sprint',
      { ...ACTION, kind: 'issueDeleted', sprintId: 'sprint-1' },
      ['board'],
    ],
    ['a deletion from the backlog', { ...ACTION, kind: 'issueDeleted', sprintId: null }, []],
    [
      'a move into a sprint',
      { ...ACTION, kind: 'issueSprintChanged', fromSprintId: null, toSprintId: 'sprint-1' },
      ['board'],
    ],
    [
      'a move out of a sprint',
      { ...ACTION, kind: 'issueSprintChanged', fromSprintId: 'sprint-1', toSprintId: null },
      ['board'],
    ],
    [
      'a new comment',
      { ...COMMENT, kind: 'commentAdded', assigneeId: null, mentionedUserIds: [] },
      [],
    ],
    ['a new mention', { ...COMMENT, kind: 'mentionsAdded', mentionedUserIds: ['vera'] }, []],
    ['a deleted comment', { ...COMMENT, kind: 'commentDeleted' }, []],
  ];

  it.each(actions)('announces what %s changes', async (_name, action, expected) => {
    const { listener, received } = setUp();

    await listener.onIssueAction(action);

    expect(received).toEqual(expected);
  });

  it('announces a change of a retro', async () => {
    const { listener, received } = setUp();

    await listener.onRetroChange({ organizationId: 'org-1', projectId: ACTION.projectId });

    expect(received).toEqual(['retro']);
  });

  it('keeps the message inside the project of the action', async () => {
    const { listener, received } = setUp();

    await listener.onIssueAction({ ...CHANGE, projectId: 'project-web' });

    expect(received).toEqual([]);
  });

  it('reaches the other subscribers when one of them fails', async () => {
    const changes = new InMemoryProjectChanges();
    const received: string[] = [];
    changes.subscribe(ACTION.projectId, {
      changed: () => {
        throw new Error('broken subscriber');
      },
      ended: () => {},
    });
    changes.subscribe(ACTION.projectId, {
      changed: (kind) => received.push(kind),
      ended: () => {},
    });

    await new ProjectChangeListener(new ImmediateUnitOfWork(), changes).onIssueAction(CHANGE);

    expect(received).toEqual(['board']);
  });
});
