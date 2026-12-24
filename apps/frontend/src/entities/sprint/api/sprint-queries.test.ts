import { ApiResponseError } from '@/shared/api/http';
import { QueryClient } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/server';
import { sprintDefaultsQuery, sprintKeys } from './sprint-queries';

describe('sprintDefaultsQuery', () => {
  it('parses the defaults of the next sprint', async () => {
    server.use(
      http.get('*/api/organizations/org-1/projects/TKT/sprints/defaults', () =>
        HttpResponse.json({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      ),
    );

    const defaults = await new QueryClient().fetchQuery(sprintDefaultsQuery('org-1', 'TKT'));

    expect(defaults).toEqual({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' });
  });

  it('rejects an answer that breaks the contract', async () => {
    server.use(
      http.get('*/api/organizations/org-1/projects/TKT/sprints/defaults', () =>
        HttpResponse.json({ number: 2, startDate: 'soon' }),
      ),
    );

    await expect(
      new QueryClient().fetchQuery({ ...sprintDefaultsQuery('org-1', 'TKT'), retry: false }),
    ).rejects.toBeInstanceOf(ApiResponseError);
  });

  it('keys the query by organization and project', () => {
    expect(sprintKeys.defaults('org-1', 'TKT')).toEqual(['sprints', 'org-1', 'defaults', 'TKT']);
  });
});
