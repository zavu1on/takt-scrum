import type { Locator, Page } from '@playwright/test';
import { expect, type Account, type OrganizationSummary, type ProjectSummary } from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

export function projectUrl(organization: OrganizationSummary, project: ProjectSummary) {
  return `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}`;
}

/** Creates a planned sprint with explicit dates through the API. */
export async function createSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
  dates: { startDate: string; endDate: string },
) {
  const response = await account.api.post(`${projectUrl(organization, project)}/sprints`, {
    headers: { Origin: APP_ORIGIN },
    data: { name, ...dates },
  });
  expect(response.status(), 'sprint was not created').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Puts an issue into a sprint, or into the backlog for `null`, after another issue or first. */
export async function moveIssue(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueId: string,
  sprintId: string | null,
  afterIssueId: string | null = null,
) {
  const response = await account.api.put(
    `${projectUrl(organization, project)}/issues/${issueId}/backlog-position`,
    { headers: { Origin: APP_ORIGIN }, data: { sprintId, afterIssueId } },
  );
  expect(response.status(), 'issue was not moved').toBe(204);
}

/** Starts a planned sprint with a goal and dates. */
export async function startSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintId: string,
  body: { goal: string; startDate: string; endDate: string },
) {
  const response = await account.api.post(
    `${projectUrl(organization, project)}/sprints/${sprintId}/start`,
    { headers: { Origin: APP_ORIGIN }, data: body },
  );
  expect(response.status(), 'sprint was not started').toBe(200);
}

/** Completes an active sprint and moves its open issues to the backlog. */
export async function completeSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintId: string,
) {
  const response = await account.api.post(
    `${projectUrl(organization, project)}/sprints/${sprintId}/complete`,
    { headers: { Origin: APP_ORIGIN }, data: { openIssuesTo: 'backlog' } },
  );
  expect(response.status(), 'sprint was not completed').toBe(200);
}

/** The card of an issue inside a column or the whole page. */
export const cardIn = (where: Locator, key: string) =>
  where.getByRole('button', { name: new RegExp(key) });

/** Drags a card to a column with real mouse events, in steps so the 6 px threshold is passed. */
export async function dragCard(page: Page, card: Locator, column: Locator) {
  const from = await card.boundingBox();
  const to = await column.boundingBox();
  expect(from, 'card has no box').not.toBeNull();
  expect(to, 'column has no box').not.toBeNull();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2 + 10, from!.y + from!.height / 2 + 10, {
    steps: 3,
  });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 15 });
  await page.mouse.up();
}
