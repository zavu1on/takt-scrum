import { beforeEach, describe, expect, it } from 'vitest';
import { IssueFields } from '../../domain/issue-change.js';
import {
  IssueCreatedEvent,
  IssueEventValueChange,
  IssueUpdatedEvent,
  type IssueEventBase,
} from '../../domain/issue-event.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { FakeIssueParticipants } from '../../testing/fake-issue-participants.js';
import { FakeIssueUserDirectory } from '../../testing/fake-issue-user-directory.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueHistoryQuery } from '../../testing/in-memory-issue-history.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { GetIssueHistoryUseCase } from './get-issue-history.use-case.js';

describe('GetIssueHistoryUseCase', () => {
  let log: InMemoryIssueActivityLog;
  let users: FakeIssueUserDirectory;
  let participants: FakeIssueParticipants;
  let getHistory: GetIssueHistoryUseCase;

  beforeEach(async () => {
    log = new InMemoryIssueActivityLog();
    users = new FakeIssueUserDirectory();
    participants = new FakeIssueParticipants();
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'issue-1', number: 1 }));
    getHistory = new GetIssueHistoryUseCase(
      issues,
      new InMemoryIssueHistoryQuery(log),
      users,
      participants,
    );
  });

  const base = (id: string, actorId: string, minute: number): IssueEventBase => ({
    id,
    organizationId: 'org-1',
    projectId: 'project-1',
    issueId: 'issue-1',
    actorId,
    occurredAt: new Date(Date.UTC(2026, 11, 15, 10, minute)),
  });
  const run = (ref = 'TKT-1') =>
    getHistory.execute({ organizationId: 'org-1', projectId: 'project-1', projectKey: 'TKT', ref });

  it('lists the events from the oldest to the newest', async () => {
    users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
    await log.append([
      IssueCreatedEvent.of(base('e2', 'anna', 5)),
      IssueCreatedEvent.of(base('e1', 'anna', 1)),
    ]);

    expect((await run()).map((card) => card.event.id)).toEqual(['e1', 'e2']);
  });

  it('marks an author who is still in the organization as a current member', async () => {
    users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
    participants.addOrganizationMember('anna');
    await log.append([IssueCreatedEvent.of(base('e1', 'anna', 1))]);

    const [card] = await run();

    expect(card?.actor).toEqual({
      userId: 'anna',
      name: 'Анна',
      avatarUrl: null,
      formerMember: false,
    });
  });

  it('marks an author who left the organization as a former member', async () => {
    users.add({ userId: 'vera', name: 'Вера', avatarUrl: null });
    await log.append([IssueCreatedEvent.of(base('e1', 'vera', 1))]);

    const [card] = await run();

    expect(card?.actor).toMatchObject({ userId: 'vera', formerMember: true });
  });

  it('gives no author when the author deleted the account', async () => {
    await log.append([IssueCreatedEvent.of(base('e1', 'gone', 1))]);

    const [card] = await run();

    expect(card?.actor).toBeNull();
  });

  it('gives the users of the assignee changes, and none for a deleted assignee', async () => {
    users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
    users.add({ userId: 'vera', name: 'Вера', avatarUrl: 'v.png' });
    await log.append([
      IssueUpdatedEvent.restore(
        base('e1', 'anna', 1),
        new IssueEventValueChange(IssueFields.Assignee, 'vera', 'gone'),
      ),
    ]);

    const [card] = await run();

    expect([...card!.assignees.keys()]).toEqual(['vera']);
    expect(card!.assignees.get('vera')).toEqual({
      userId: 'vera',
      name: 'Вера',
      avatarUrl: 'v.png',
    });
  });

  it('does not list the events of another issue', async () => {
    await log.append([IssueCreatedEvent.of({ ...base('e1', 'anna', 1), issueId: 'issue-2' })]);

    expect(await run()).toEqual([]);
  });

  it('refuses an issue that the project does not have', async () => {
    await expect(run('TKT-99')).rejects.toBeInstanceOf(IssueNotFoundError);
  });
});
