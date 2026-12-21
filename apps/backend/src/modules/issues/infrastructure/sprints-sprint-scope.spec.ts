import { describe, expect, it, vi } from 'vitest';
import type { AddIssueToSprintScopeUseCase } from '../../sprints/application/use-cases/add-issue-to-sprint-scope.use-case.js';
import type { RecordSprintEstimateChangeUseCase } from '../../sprints/application/use-cases/record-sprint-estimate-change.use-case.js';
import type { RemoveIssueFromSprintScopeUseCase } from '../../sprints/application/use-cases/remove-issue-from-sprint-scope.use-case.js';
import { SprintsSprintScope } from './sprints-sprint-scope.js';

describe('SprintsSprintScope', () => {
  const base = {
    organizationId: 'org-1',
    projectId: 'project-1',
    sprintId: 'sprint-1',
    issueId: 'issue-1',
    actorUserId: 'user-1',
    at: new Date('2027-01-06T10:00:00Z'),
  };

  const build = () => {
    const add = { execute: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) };
    const remove = { execute: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) };
    const estimate = { execute: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) };
    const adapter = new SprintsSprintScope(
      add as unknown as AddIssueToSprintScopeUseCase,
      remove as unknown as RemoveIssueFromSprintScopeUseCase,
      estimate as unknown as RecordSprintEstimateChangeUseCase,
    );
    return { add, remove, estimate, adapter };
  };

  it('passes the fields of an addition to the add use case', async () => {
    const { add, adapter } = build();

    await adapter.issueAdded({ ...base, points: 5 });

    expect(add.execute).toHaveBeenCalledWith({ ...base, points: 5 });
  });

  it('passes the fields of a removal to the remove use case', async () => {
    const { remove, adapter } = build();

    await adapter.issueRemoved({ ...base, points: 8 });

    expect(remove.execute).toHaveBeenCalledWith({ ...base, points: 8 });
  });

  it('passes the fields of an estimate change to the record use case', async () => {
    const { estimate, adapter } = build();

    await adapter.estimateChanged({ ...base, from: 3, to: null });

    expect(estimate.execute).toHaveBeenCalledWith({ ...base, from: 3, to: null });
  });
});
