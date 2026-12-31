import { screen, waitFor, within } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import type { BoardIssue, ProjectAccess } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { expect } from 'vitest';
import { commentsAre } from '@/test/comments';
import { liveEventSources } from '@/test/event-source';
import { backlogIs, labelsAre, makeBoardIssue, makeSprint } from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
export const BOARD_URL = '*/api/organizations/:orgId/projects/:key/board';

export const form = () => makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' });

/** Signs in and serves a board whose issues the test changes, as another member would. */
export function signedInBoard(
  issues: BoardIssue[] = [form()],
  access: ProjectAccess = LEAD_ACCESS,
) {
  const sprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });
  const served = { sprint, issues, reads: 0 };
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    http.get(BOARD_URL, () => {
      served.reads += 1;
      return HttpResponse.json({ sprint, issues: served.issues });
    }),
    commentsAre([]),
    backlogIs([]),
    projectMembersAre([]),
    labelsAre([]),
  );
  return served;
}

export const column = (name: string) =>
  screen.getByRole('region', { name: new RegExp(`^${name}`) });

export const cardIn = (name: string, title: string) =>
  within(column(name)).queryByRole('button', { name: new RegExp(title) });

/** The stream the page holds now. */
export async function stream() {
  await waitFor(() => expect(liveEventSources()).toHaveLength(1));
  return liveEventSources()[0]!;
}

/** Opens the board and its stream, and waits for the read that follows the open. */
export async function openBoard(served: { reads: number }, queryClient?: QueryClient) {
  renderWithProviders('/o/acme/p/TKT/board', queryClient && { queryClient });
  const source = await stream();
  const reads = served.reads;
  source.open();
  await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
  return source;
}
