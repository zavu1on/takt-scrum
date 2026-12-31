import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { EXCEPTIONS, type AccessibilityException } from './accessibility-exceptions';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** The two themes on a wide screen, and the light one on a phone. */
export const VARIANTS = [
  { name: 'light theme, 1280 px', theme: 'light', width: 1280, height: 800 },
  { name: 'dark theme, 1280 px', theme: 'dark', width: 1280, height: 800 },
  { name: 'light theme, 390 px', theme: 'light', width: 390, height: 844 },
] as const;

export type Variant = (typeof VARIANTS)[number];

/** Sets the size and the color scheme. Users with the system theme follow the scheme. */
export async function useVariant(page: Page, { theme, width, height }: Variant) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: theme });
}

/**
 * Opens an address and checks the page in the current variant.
 *
 * @param ready A part of the page that shows only with its data, so an empty page cannot pass.
 */
export async function checkScreen(
  page: Page,
  { theme }: Variant,
  screen: string,
  path: string,
  ready: Locator,
) {
  await page.goto(path);
  await expect(ready).toBeVisible();
  const html = page.locator('html');
  if (theme === 'dark') await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
  await expectAccessible(page, { screen });
}

/**
 * Fails on every violation of WCAG 2.0 and 2.1, levels A and AA.
 *
 * @param screen The name of the screen in the failure message and in the list of exceptions.
 * @param layer Checks only this element, for example an open dialog. The page below is hidden
 *   from screen readers while a layer is open, so it is checked without the layer.
 * @param exceptions Only tests of the check itself give their own list.
 * @throws if there is a violation without an exception, or an exception without a violation.
 */
export async function expectAccessible(
  page: Page,
  {
    screen,
    layer,
    exceptions = EXCEPTIONS,
  }: { screen: string; layer?: Locator; exceptions?: AccessibilityException[] },
) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // A dialog that still fades in has pale colors, and axe would report them.
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.all(finite.map((animation) => animation.finished.catch(() => undefined)));
  });
  const theme = await page.evaluate(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  const width = page.viewportSize()!.width;

  const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (layer) {
    await layer.evaluate((element) => element.setAttribute('data-axe-layer', ''));
    builder.include('[data-axe-layer]');
  }
  const { violations } = await builder.analyze();
  if (layer) await layer.evaluate((element) => element.removeAttribute('data-axe-layer'));

  const entries = exceptions.filter(
    (entry) =>
      entry.screen === screen &&
      (entry.theme ?? theme) === theme &&
      (entry.width ?? width) === width,
  );
  const where = `screen "${screen}", ${theme} theme, ${width} px`;
  const problems = violations
    .filter(({ id }) => !entries.some(({ rule }) => rule === id))
    .flatMap((violation) =>
      violation.nodes.map(
        (node) =>
          `${where}: rule ${violation.id} (${violation.help}), element ${node.target.join(' ')}\n` +
          `  ${node.html}\n  ${node.failureSummary}`,
      ),
    );
  const stale = entries
    .filter(({ rule }) => !violations.some(({ id }) => id === rule))
    .map(
      (entry) =>
        `${where}: stale exception for rule ${entry.rule} ("${entry.reason}"), remove it from the list`,
    );
  if (problems.length + stale.length > 0) throw new Error([...problems, ...stale].join('\n'));
}
