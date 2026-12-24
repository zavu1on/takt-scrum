import { describe, expect, it } from 'vitest';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { FindIssueRefsUseCase } from './find-issue-refs.use-case.js';

describe('FindIssueRefsUseCase', () => {
  it('returns the number and the title of the issues of the organization that are not deleted', async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'live', number: 1, title: 'Настроить CI' }));
    await issues.add(anIssue({ id: 'deleted', number: 2, deletedAt: new Date() }));
    await issues.add(anIssue({ id: 'foreign', number: 3, organizationId: 'org-2' }));
    await issues.add(anIssue({ id: 'not-asked', number: 4 }));

    const refs = await new FindIssueRefsUseCase(issues).execute({
      organizationId: 'org-1',
      issueIds: ['live', 'deleted', 'foreign', 'unknown'],
    });

    expect(refs).toEqual([{ id: 'live', number: 1, title: 'Настроить CI' }]);
  });
});
