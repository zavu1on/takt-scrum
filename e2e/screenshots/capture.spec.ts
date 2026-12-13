import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test, TEST_PASSWORD } from '../fixtures';
import { screenshotSetups } from './setups';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** One page to capture, as listed in the file that SHOTS_ROUTES points to. */
interface ShotRoute {
  /** File name stem, for example `profile`. */
  name: string;
  /** App path, for example `/me/profile`. */
  path: string;
  auth: 'guest' | 'user';
  /** Key of `screenshotSetups` that prepares data and returns the final path. */
  setup?: string;
}

const routesFile = process.env.SHOTS_ROUTES;
const outDir = process.env.SHOTS_DIR;
if (!routesFile || !outDir) {
  throw new Error(
    'Set SHOTS_ROUTES to a JSON file with routes and SHOTS_DIR to the output folder.',
  );
}
const routes = JSON.parse(readFileSync(routesFile, 'utf8')) as ShotRoute[];
mkdirSync(outDir, { recursive: true });

for (const route of routes) {
  test(`${route.name} (${route.path})`, async ({ page }, testInfo) => {
    if (route.auth === 'user') {
      // page.request shares the cookie jar of the page, so the session cookie lands in the
      // context that keeps the project's device emulation. The signedInPage fixture would not.
      const response = await page.request.post(`${BACKEND_URL}/api/auth/sign-up/email`, {
        headers: { Origin: APP_ORIGIN },
        data: {
          name: 'Анна Смирнова',
          email: `shots-${randomUUID()}@example.com`,
          password: TEST_PASSWORD,
          timezone: 'Europe/Moscow',
        },
      });
      expect(response.ok(), `sign-up failed: ${response.status()}`).toBe(true);
    }

    let path = route.path;
    if (route.setup) {
      const setup = screenshotSetups[route.setup];
      if (!setup) throw new Error(`Unknown screenshot setup "${route.setup}"`);
      path = await setup(page, route.path);
    }

    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(outDir, `${route.name}-${testInfo.project.name}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  });
}
