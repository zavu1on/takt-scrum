import { describe, expect, it } from 'vitest';
import { IssueFields } from '../../domain/issue-change.js';
import { IssueEventValueChange, IssueUpdatedEvent } from '../../domain/issue-event.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { ReleaseAssigneesUseCase } from './release-assignees.use-case.js';

describe('ReleaseAssigneesUseCase', () => {
  const setup = async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'a', number: 1, assigneeId: 'vera', sprintId: 's1' }));
    await issues.add(anIssue({ id: 'b', number: 2, assigneeId: 'gleb' }));
    await issues.add(anIssue({ id: 'c', number: 3, projectId: 'project-2', assigneeId: 'vera' }));
    await issues.add(
      anIssue({ id: 'd', number: 1, organizationId: 'org-2', projectId: 'p3', assigneeId: 'vera' }),
    );
    const activity = new InMemoryIssueActivityLog();
    const now = new Date('2026-12-15T10:00:00Z');
    const reported: IssueAction[] = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    return {
      reported,
      issues,
      activity,
      now,
      useCase: new ReleaseAssigneesUseCase(issues, activity, new FixedClock(now), actions),
    };
  };
  const assigneeOf = async (issues: InMemoryIssueRepository, projectId: string, id: string) =>
    (await issues.findInProject(projectId, id))?.assigneeId;

  it('releases only the given users in the whole organization', async () => {
    const { issues, useCase } = await setup();

    await useCase.execute({
      organizationId: 'org-1',
      projectId: null,
      actorUserId: 'anna',
      userIds: ['vera'],
    });

    expect(await assigneeOf(issues, 'project-1', 'a')).toBeNull();
    expect(await assigneeOf(issues, 'project-2', 'c')).toBeNull();
    expect(await assigneeOf(issues, 'project-1', 'b')).toBe('gleb');
    expect(await assigneeOf(issues, 'p3', 'd')).toBe('vera');
  });

  it('releases the users only in the given project', async () => {
    const { issues, useCase } = await setup();

    await useCase.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      actorUserId: 'anna',
      userIds: ['vera'],
    });

    expect(await assigneeOf(issues, 'project-1', 'a')).toBeNull();
    expect(await assigneeOf(issues, 'project-2', 'c')).toBe('vera');
  });

  it('records the release of each issue of the released user with the actor and the time', async () => {
    const { activity, now, useCase } = await setup();

    await useCase.execute({
      organizationId: 'org-1',
      projectId: null,
      actorUserId: 'anna',
      userIds: ['vera'],
    });

    const events = activity.all();
    expect(events.map((event) => event.issueId).toSorted()).toEqual(['a', 'c']);
    for (const event of events) {
      expect(event).toBeInstanceOf(IssueUpdatedEvent);
      expect(event).toMatchObject({ organizationId: 'org-1', actorId: 'anna', occurredAt: now });
      expect((event as IssueUpdatedEvent).change).toEqual(
        new IssueEventValueChange(IssueFields.Assignee, 'vera', null),
      );
    }
    expect(events.find((event) => event.issueId === 'c')?.projectId).toBe('project-2');
  });

  it('reports each released issue with its sprint, so that its Pulse follows', async () => {
    const { reported, now, useCase } = await setup();

    await useCase.execute({
      organizationId: 'org-1',
      projectId: null,
      actorUserId: 'anna',
      userIds: ['vera'],
    });

    const released = (issueId: string, projectId: string, sprintId: string | null) => ({
      kind: 'issueChanged',
      organizationId: 'org-1',
      projectId,
      issueId,
      actorUserId: 'anna',
      occurredAt: now,
      sprintId,
      assigneeId: null,
      assigned: false,
      statusChange: null,
    });
    expect(reported).toEqual([released('a', 'project-1', 's1'), released('c', 'project-2', null)]);
  });

  it('records no event for the issues of other assignees or when nobody is released', async () => {
    const { activity, useCase } = await setup();

    await useCase.execute({
      organizationId: 'org-1',
      projectId: null,
      actorUserId: 'anna',
      userIds: ['nobody'],
    });

    expect(activity.all()).toEqual([]);
  });
});
