import { QueryClient } from '@tanstack/react-query';
import { server } from '@/test/server';
import { issueDetailIs, issueNotFound, makeIssueDetail } from '@/test/issues';
import { ApiRequestError } from '@/shared/api/http';
import { issueDetailQuery } from './issue-queries';

describe('issueDetailQuery', () => {
  it('loads the card of an issue by key', async () => {
    const detail = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    server.use(issueDetailIs(detail));

    const loaded = await new QueryClient().fetchQuery(issueDetailQuery('org-1', 'TKT', 'TKT-1'));

    expect(loaded.title).toBe('Настроить CI');
  });

  it('fails with a 404 error for an unknown key', async () => {
    server.use(issueNotFound());

    const result = new QueryClient().fetchQuery(issueDetailQuery('org-1', 'TKT', 'TKT-9'));

    await expect(result).rejects.toMatchObject({ status: 404 });
    await expect(result).rejects.toBeInstanceOf(ApiRequestError);
  });
});
