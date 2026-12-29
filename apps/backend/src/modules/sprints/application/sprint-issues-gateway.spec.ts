import { describe, expect, it } from 'vitest';
import { FakeSprintIssues } from '../testing/fake-sprint-issues.js';
import { SprintIssuesGateway } from './sprint-issues-gateway.js';

describe('SprintIssuesGateway', () => {
  it('fails when no source is bound', async () => {
    const gateway = new SprintIssuesGateway();

    await expect(gateway.lockBacklog('project-1')).rejects.toThrow('No sprint issues source');
    await expect(gateway.listIssues('project-1', 'sprint-1')).rejects.toThrow(
      'No sprint issues source',
    );
  });

  it('passes the calls to the bound source', async () => {
    const source = new FakeSprintIssues([{ issueId: 'issue-1', storyPoints: 5 }]);
    const gateway = new SprintIssuesGateway();
    gateway.bind(source);

    await gateway.lockBacklog('project-1');
    const issues = await gateway.listIssues('project-1', 'sprint-1');

    expect(source.lockCalls).toBe(1);
    expect(issues).toEqual([{ issueId: 'issue-1', storyPoints: 5, done: false }]);
  });

  it('passes the status histories of the bound source', async () => {
    const source = new FakeSprintIssues();
    const changes = [{ at: new Date('2027-01-05T09:00:00Z'), wasDone: false, isDone: true }];
    source.historyOf({ issueId: 'issue-1', done: true, changes });
    const gateway = new SprintIssuesGateway();
    gateway.bind(source);

    const histories = await gateway.statusHistories('project-1', ['issue-1']);

    expect(histories).toEqual([{ issueId: 'issue-1', done: true, changes }]);
  });
});
