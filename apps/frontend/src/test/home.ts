import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect } from 'vitest';
import { myIssuesQuery } from '@/entities/issue';
import { activeSprintsQuery } from '@/entities/sprint';
import { server } from './server';

/**
 * Keeps the two queries of the home of an organization mounted and counts their requests. It
 * returns after the first read of both.
 */
export async function watchHomeQueries(queryClient: QueryClient, organizationId = 'org-1') {
  const reads = { myIssues: 0, activeSprints: 0 };
  server.use(
    http.get('*/api/organizations/:orgId/my-issues', () => {
      reads.myIssues += 1;
      return HttpResponse.json({ issues: [] });
    }),
    http.get('*/api/organizations/:orgId/active-sprints', () => {
      reads.activeSprints += 1;
      return HttpResponse.json({ sprints: [] });
    }),
  );
  new QueryObserver(queryClient, myIssuesQuery(organizationId)).subscribe(() => undefined);
  new QueryObserver(queryClient, activeSprintsQuery(organizationId)).subscribe(() => undefined);
  await waitFor(() => expect(reads).toEqual({ myIssues: 1, activeSprints: 1 }));
  return reads;
}
