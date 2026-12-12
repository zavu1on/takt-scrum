import type { Page } from '@playwright/test';

/**
 * Prepares the data a page needs before its screenshot and returns the path to open.
 * The page is already signed in for routes with `auth: "user"`.
 *
 * @param page - The page of the screenshot context; `page.request` shares its cookies.
 * @param path - The `path` of the route, which the setup may use as a template.
 * @returns The final path to open, for example with a created project key filled in.
 */
export type ScreenshotSetup = (page: Page, path: string) => Promise<string>;

/** Setups by name, referenced from the `setup` field of a route in the routes file. */
export const screenshotSetups: Record<string, ScreenshotSetup> = {};
