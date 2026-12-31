import { expect, type Page } from '@playwright/test';

/** Non-text contrast of WCAG 2.1: the focus indicator against the color it is drawn on. */
const MIN_CONTRAST = 3;
const MAX_PRESSES = 200;

export interface FocusedElement {
  element: string;
  /** The best contrast of the indicators; 0 when focus changes nothing that is visible. */
  contrast: number;
}

/**
 * Presses `Tab` until the focus comes back to an element it had, and measures the focus indicator
 * of each element. An indicator is an outline, a ring or a border that shows only with the focus,
 * on the element, on its `::after` or on the wrapper of a field. Visited elements get the
 * attribute `data-focus-walked`. Call it when the page has all its data.
 *
 * @returns Every element the walk reached, and those of them with a contrast below 3:1.
 */
export async function walkFocus(page: Page) {
  await expectLoaded(page);
  // A ring that still fades in has a paler color than the final one.
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important }',
  });
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    type Styles = Record<'outline' | 'shadow' | 'border', string>;
    const read = (element: Element, pseudo?: string): Styles => {
      const style = getComputedStyle(element, pseudo);
      return {
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        shadow: style.boxShadow,
        border: `${style.borderTopWidth} ${style.borderTopColor}`,
      };
    };
    // The styles without the focus, to tell an indicator from a decoration that is always there.
    const before = new Map<Element, { own: Styles; after: Styles }>();
    for (const element of document.querySelectorAll('*')) {
      before.set(element, { own: read(element), after: read(element, '::after') });
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    /** Paints the colors one over another and returns the relative luminance of the result. */
    const luminance = (colors: string[]) => {
      context.fillStyle = 'white';
      context.fillRect(0, 0, 1, 1);
      for (const color of colors) {
        context.fillStyle = 'transparent';
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const pixel = context.getImageData(0, 0, 1, 1).data;
      // `Array.from`, because `map` of a pixel array would round each result to a whole number.
      const [r, g, b] = Array.from(pixel.slice(0, 3), (channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const backgrounds = (from: Element | null) => {
      const colors: string[] = [];
      for (let node = from; node; node = node.parentElement) {
        colors.unshift(getComputedStyle(node).backgroundColor);
      }
      return colors;
    };

    function measure() {
      const focused = document.activeElement!;
      const wrapper = focused.parentElement?.closest('[data-slot="input-group"], .rounded-lg');
      const candidates: { element: Element; pseudo?: '::after' }[] = [
        { element: focused },
        { element: focused, pseudo: '::after' },
      ];
      if (wrapper && focused.matches('input, textarea, [contenteditable="true"]')) {
        candidates.push({ element: wrapper });
      }

      let best = 0;
      for (const { element, pseudo } of candidates) {
        const style = getComputedStyle(element, pseudo);
        if (pseudo && style.content === 'none') continue;
        const now = read(element, pseudo);
        const old = before.get(element)?.[pseudo ? 'after' : 'own'];
        // `::after` with `inset-0` is drawn over its positioned ancestor, not over the element.
        let box = element;
        if (pseudo) {
          while (box.parentElement && getComputedStyle(box).position === 'static') {
            box = box.parentElement;
          }
        }
        const indicators: { color: string; inset: boolean }[] = [];
        if (
          now.outline !== old?.outline &&
          style.outlineStyle !== 'none' &&
          parseFloat(style.outlineWidth) >= 1
        ) {
          indicators.push({
            color: style.outlineColor,
            inset: parseFloat(style.outlineOffset) < 0,
          });
        }
        if (now.shadow !== old?.shadow && now.shadow !== 'none') {
          // Only a ring counts: no offset, no blur and a spread of at least 1 px.
          for (const layer of now.shadow.split(/,(?![^(]*\))/)) {
            const color = /[a-z-]+\([^)]*\)/.exec(layer)?.[0];
            const lengths = layer
              .replace(color ?? '', '')
              .match(/-?[\d.]+px/g)
              ?.map(parseFloat);
            if (!color || !lengths) continue;
            const [x, y, blur, spread = 0] = lengths;
            if (x === 0 && y === 0 && blur === 0 && spread >= 1) {
              indicators.push({ color, inset: layer.includes('inset') });
            }
          }
        }
        if (old && now.border !== old.border && parseFloat(style.borderTopWidth) >= 1) {
          indicators.push({ color: style.borderTopColor, inset: false });
        }

        for (const { color, inset } of indicators) {
          const behind = backgrounds(inset ? box : box.parentElement);
          const [light, dark] = [luminance([...behind, color]), luminance(behind)].toSorted(
            (a, b) => b - a,
          );
          best = Math.max(best, (light! + 0.05) / (dark! + 0.05));
        }
      }
      const name =
        focused.getAttribute('aria-label') ||
        focused.textContent?.trim() ||
        focused.getAttribute('name') ||
        '';
      return {
        element: `${focused.tagName.toLowerCase()} "${name.slice(0, 60)}"`,
        contrast: Math.round(best * 100) / 100,
      };
    }
    Object.assign(window, { measureFocus: measure });
  });

  const reached: FocusedElement[] = [];
  for (let presses = 0; presses < MAX_PRESSES; presses++) {
    await page.keyboard.press('Tab');
    const step = await page.evaluate(() => {
      const focused = document.activeElement;
      // Between the last and the first element the focus leaves the page.
      if (!focused || focused === document.body) return 'outside';
      if (focused.hasAttribute('data-focus-walked')) return 'again';
      focused.setAttribute('data-focus-walked', 'true');
      // The button of the query devtools is not part of the app: only the dev server adds it.
      if (focused.closest('[class*="tsqd-"]')) return 'outside';
      return (window as unknown as { measureFocus: () => FocusedElement }).measureFocus();
    });
    if (step === 'again') {
      return { reached, weak: reached.filter(({ contrast }) => contrast < MIN_CONTRAST) };
    }
    if (step !== 'outside') reached.push(step);
  }
  throw new Error(`the focus did not come back after ${MAX_PRESSES} presses of Tab`);
}

async function expectLoaded(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}
