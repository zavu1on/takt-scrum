import { createServer } from 'node:net';
import { chromium, type Locator, type Page } from '@playwright/test';
import lighthouse, { desktopConfig } from 'lighthouse';
import { OLEG } from '../demo/account';
import { expect, test } from '../fixtures';
import {
  lighthouseReport,
  type LighthouseRun,
  type MeasuredPage,
} from '../support/lighthouse-report';

const ORIGIN = 'http://localhost:3000';
const HOME = '/o/takt-demo';
const SHOP = `${HOME}/p/SHOP`;
const RUNS = 3;

interface Target {
  name: string;
  path: string;
  checksLcp?: boolean;
  /** The address that the page ends on, when the app replaces `path` with another one. */
  endsOn?: RegExp;
  /** A part of the page that shows only with its data. */
  ready: (page: Page) => Locator;
}

const GUEST_PAGES: Target[] = [
  {
    name: 'sign-in',
    path: '/login',
    ready: (page) => page.getByRole('button', { name: 'Войти', exact: true }),
  },
];

const MEMBER_PAGES: Target[] = [
  {
    name: 'organization home',
    path: HOME,
    checksLcp: true,
    ready: (page) =>
      page.getByRole('region', { name: 'Активные спринты' }).getByRole('listitem').first(),
  },
  {
    name: 'backlog',
    path: `${SHOP}/backlog`,
    ready: (page) => page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem').first(),
  },
  {
    name: 'board',
    path: `${SHOP}/board`,
    ready: (page) => page.getByRole('button', { name: /SHOP-\d+/ }).first(),
  },
  {
    name: 'active sprint',
    path: `${SHOP}/sprints/active`,
    // The app replaces this address with the page of the sprint that is active.
    endsOn: /\/sprints\/\d+$/,
    ready: (page) => page.getByRole('region', { name: 'Пульс спринта' }),
  },
];

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') reject(new Error('no port'));
      else server.close(() => resolve(address.port));
    });
  });
}

/** One run in desktop mode. Lighthouse clears the cache before it, and the cookies stay. */
async function run(
  port: number,
  { path, endsOn }: Pick<Target, 'path' | 'endsOn'>,
): Promise<LighthouseRun> {
  const result = await lighthouse(
    `${ORIGIN}${path}`,
    { port, onlyCategories: ['performance', 'accessibility'], logLevel: 'error' },
    desktopConfig,
  );
  if (!result) throw new Error(`Lighthouse gave no result for ${path}`);
  const { lhr } = result;
  if (lhr.runtimeError) throw new Error(`${path}: ${lhr.runtimeError.message}`);
  // A redirect would measure another page, for example the sign-in form after a lost session.
  const shown = new URL(lhr.finalDisplayedUrl).pathname;
  if (endsOn) expect(shown).toMatch(endsOn);
  else expect(shown).toBe(path);

  const value = (name: string, number: number | null | undefined) => {
    if (typeof number !== 'number') throw new Error(`${path}: Lighthouse has no ${name}`);
    return number;
  };
  const score = (category: string) =>
    Math.round(value(category, lhr.categories[category]?.score) * 100);
  const audit = (id: string) => value(id, lhr.audits[id]?.numericValue);
  return {
    performance: score('performance'),
    accessibility: score('accessibility'),
    lcpMs: audit('largest-contentful-paint'),
    cls: audit('cumulative-layout-shift'),
  };
}

async function measure(page: Page, port: number, targets: Target[]): Promise<MeasuredPage[]> {
  const measured: MeasuredPage[] = [];
  for (const { ready, ...target } of targets) {
    // An error page is fast and accessible, so the page is checked to show its data first.
    await page.goto(target.path);
    await expect(ready(page)).toBeVisible();
    // Leaves the page, so its requests and live updates do not run next to the measurement.
    await page.goto('about:blank');
    const runs: LighthouseRun[] = [];
    for (let index = 0; index < RUNS; index += 1) runs.push(await run(port, target));
    measured.push({ ...target, runs });
  }
  return measured;
}

test('the pages of the demo meet the Lighthouse limits', async () => {
  test.setTimeout(10 * 60_000);
  const port = await freePort();
  // Lighthouse needs a debugging port, and its tabs share the cookies of this context.
  const context = await chromium.launchPersistentContext('', {
    args: [`--remote-debugging-port=${port}`],
    baseURL: ORIGIN,
    locale: 'ru-RU',
  });
  try {
    const page = await context.newPage();
    // The sign-in page is for guests, so it is measured before the sign-in.
    const guest = await measure(page, port, GUEST_PAGES);

    await page.goto('/login');
    await page.getByLabel('Email').fill(OLEG.email);
    await page.getByLabel('Пароль', { exact: true }).fill(OLEG.password);
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/);

    const { table, failures } = lighthouseReport([
      ...guest,
      ...(await measure(page, port, MEMBER_PAGES)),
    ]);
    console.log(`\nMedians of ${RUNS} runs in desktop mode:\n\n${table}\n`);
    expect(failures, `Limits are not met:\n${failures.join('\n')}`).toEqual([]);
  } finally {
    await context.close();
  }
});
