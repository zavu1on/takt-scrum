import type { Locator } from '@playwright/test';
import { expect } from '../fixtures';

/**
 * Nothing covers the element: a hit test at its middle and near its four edges finds the element
 * itself. `toBeVisible` does not notice an overlap. It waits, because popovers zoom in.
 */
export async function expectOnTop(locator: Locator) {
  await expect
    .poll(() =>
      locator.evaluate((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
        return [
          [middle.x, middle.y],
          [left + 4, middle.y],
          [right - 4, middle.y],
          [middle.x, top + 4],
          [middle.x, bottom - 4],
        ].every(([x, y]) => element.contains(document.elementFromPoint(x!, y!)));
      }),
    )
    .toBe(true);
}
