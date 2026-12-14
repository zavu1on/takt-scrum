import { describe, expect, it } from 'vitest';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { ReleaseAssigneesUseCase } from './release-assignees.use-case.js';

describe('ReleaseAssigneesUseCase', () => {
  const setup = async () => {
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'a', number: 1, assigneeId: 'vera' }));
    await issues.add(anIssue({ id: 'b', number: 2, assigneeId: 'gleb' }));
    await issues.add(anIssue({ id: 'c', number: 3, projectId: 'project-2', assigneeId: 'vera' }));
    await issues.add(
      anIssue({ id: 'd', number: 1, organizationId: 'org-2', projectId: 'p3', assigneeId: 'vera' }),
    );
    return { issues, useCase: new ReleaseAssigneesUseCase(issues) };
  };
  const assigneeOf = async (issues: InMemoryIssueRepository, projectId: string, id: string) =>
    (await issues.findInProject(projectId, id))?.assigneeId;

  it('releases only the given users in the whole organization', async () => {
    const { issues, useCase } = await setup();

    await useCase.execute({ organizationId: 'org-1', projectId: null, userIds: ['vera'] });

    expect(await assigneeOf(issues, 'project-1', 'a')).toBeNull();
    expect(await assigneeOf(issues, 'project-2', 'c')).toBeNull();
    expect(await assigneeOf(issues, 'project-1', 'b')).toBe('gleb');
    expect(await assigneeOf(issues, 'p3', 'd')).toBe('vera');
  });

  it('releases the users only in the given project', async () => {
    const { issues, useCase } = await setup();

    await useCase.execute({ organizationId: 'org-1', projectId: 'project-1', userIds: ['vera'] });

    expect(await assigneeOf(issues, 'project-1', 'a')).toBeNull();
    expect(await assigneeOf(issues, 'project-2', 'c')).toBe('vera');
  });
});
