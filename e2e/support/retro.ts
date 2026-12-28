import type { Page } from '@playwright/test';
import { expect, type Account, type OrganizationSummary, type ProjectSummary } from '../fixtures';
import { projectUrl } from './sprint-board';

const APP_ORIGIN = 'http://localhost:3000';

export type RetroColumn = 'went_well' | 'went_wrong' | 'try_next';

/** The column names on the screen, in the order of the board. */
export const RETRO_COLUMN_NAMES = ['Что было хорошо', 'Что мешало', 'Что попробуем'];

function cardsUrl(
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintNumber: number,
) {
  return `${projectUrl(organization, project)}/sprints/${sprintNumber}/retro/cards`;
}

/** Adds a card to the retro of a completed sprint through the API. */
export async function addRetroCard(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintNumber: number,
  column: RetroColumn,
  text: string,
) {
  const response = await account.api.post(cardsUrl(organization, project, sprintNumber), {
    headers: { Origin: APP_ORIGIN },
    data: { column, text },
  });
  expect(response.status(), 'retro card was not added').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Deletes a retro card through the API. */
export async function deleteRetroCard(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintNumber: number,
  cardId: string,
) {
  const url = `${cardsUrl(organization, project, sprintNumber)}/${cardId}`;
  const response = await account.api.delete(url, { headers: { Origin: APP_ORIGIN } });
  expect(response.status(), 'retro card was not deleted').toBe(204);
}

/** One column of the retro board. */
export const retroColumn = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true });
