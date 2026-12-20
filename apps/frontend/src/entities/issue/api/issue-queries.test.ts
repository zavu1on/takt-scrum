import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { issueDetailIs, issueNotFound, makeIssueDetail, makeSearchResult } from '@/test/issues';
import { ApiRequestError } from '@/shared/api/http';
import { issueDetailQuery, issueKeys, issueSearchQuery } from './issue-queries';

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

describe('issueSearchQuery', () => {
  it('asks GET /organizations/:orgId/issues/search?q=вход and parses the results', async () => {
    const urls: string[] = [];
    server.use(
      http.get('*/api/organizations/:orgId/issues/search', ({ request }) => {
        urls.push(new URL(request.url).pathname + new URL(request.url).search);
        return HttpResponse.json([makeSearchResult({ key: 'WEB-1', title: 'Страница входа' })]);
      }),
    );

    const found = await new QueryClient().fetchQuery(issueSearchQuery('org-1', 'вход'));

    expect(urls).toEqual(['/api/organizations/org-1/issues/search?q=%D0%B2%D1%85%D0%BE%D0%B4']);
    expect(found).toMatchObject([{ key: 'WEB-1', project: { key: 'TKT' } }]);
  });

  it('rejects a response that does not match the schema', async () => {
    server.use(
      http.get('*/api/organizations/:orgId/issues/search', () => HttpResponse.json([{ id: 1 }])),
    );

    await expect(new QueryClient().fetchQuery(issueSearchQuery('org-1', 'вход'))).rejects.toThrow(
      /response/i,
    );
  });

  it('has a key under the issues of the organization', () => {
    expect(issueKeys.search('org-1', 'вход').slice(0, 2)).toEqual(issueKeys.all('org-1'));
  });
});
