// The report of `pnpm lighthouse` alone. It measures nothing and opens no page.
import { expect, test } from '../fixtures';
import { lighthouseReport, type LighthouseRun } from '../support/lighthouse-report';

const GOOD: LighthouseRun = { performance: 98, accessibility: 100, lcpMs: 1200, cls: 0 };

const runs = (...changes: Array<Partial<LighthouseRun>>) =>
  changes.map((change) => ({ ...GOOD, ...change }));

test('a missed limit names the page, the metric, the value and the limit', () => {
  const { failures } = lighthouseReport([
    { name: 'login', path: '/login', runs: runs({}, {}, {}) },
    {
      name: 'board',
      path: '/o/takt-demo/p/SHOP/board',
      runs: runs({ performance: 99 }, { performance: 84 }, { performance: 71 }),
    },
  ]);

  expect(failures).toEqual([
    'board (/o/takt-demo/p/SHOP/board): Performance is 84, the limit is at least 90',
  ]);
});

test('the median of the runs is compared, so one slow run is not a failure', () => {
  const { failures, table } = lighthouseReport([
    {
      name: 'home',
      path: '/o/takt-demo',
      checksLcp: true,
      runs: runs({ performance: 40, lcpMs: 9000, cls: 0.4 }, {}, {}),
    },
  ]);

  expect(failures).toEqual([]);
  expect(table.split('\n')[1]).toMatch(/^home +\/o\/takt-demo +98 +100 +1\.20 s +0\.000$/);
});

test('a value on the limit is met', () => {
  const onLimit = { performance: 90, accessibility: 95, lcpMs: 2500, cls: 0.1 };

  const { failures } = lighthouseReport([
    { name: 'home', path: '/o/takt-demo', checksLcp: true, runs: [onLimit, onLimit, onLimit] },
  ]);

  expect(failures).toEqual([]);
});

test('LCP is limited only on the pages that ask for it, CLS and the scores on all', () => {
  const bad = { performance: 89, accessibility: 94, lcpMs: 2600, cls: 0.101 };

  const { failures } = lighthouseReport([
    { name: 'home', path: '/o/takt-demo', checksLcp: true, runs: [bad, bad, bad] },
    { name: 'login', path: '/login', runs: [bad, bad, bad] },
  ]);

  expect(failures).toEqual([
    'home (/o/takt-demo): Performance is 89, the limit is at least 90',
    'home (/o/takt-demo): Accessibility is 94, the limit is at least 95',
    'home (/o/takt-demo): LCP is 2.60 s, the limit is at most 2.50 s',
    'home (/o/takt-demo): CLS is 0.101, the limit is at most 0.100',
    'login (/login): Performance is 89, the limit is at least 90',
    'login (/login): Accessibility is 94, the limit is at least 95',
    'login (/login): CLS is 0.101, the limit is at most 0.100',
  ]);
});
