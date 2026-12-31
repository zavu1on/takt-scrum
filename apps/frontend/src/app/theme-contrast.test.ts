import { describe, expect, it } from 'vitest';
import css from './styles.css?raw';

type Theme = 'light' | 'dark';
type Tokens = Record<string, string>;

interface Pair {
  fg: string;
  bg: string;
  min: number;
}

const TEXT = 4.5;
const UI = 3;
const ISSUE_TYPES = ['epic', 'story', 'task', 'bug'];
const LABEL_COLORS = ['violet', 'green', 'blue', 'amber', 'red', 'teal', 'pink', 'slate'];
const AVATARS = Array.from({ length: 8 }, (_, i) => `avatar-${i + 1}`);

/** Pairs from design D7. Names are token names without the leading dashes; `white` is a literal. */
const COMMON_PAIRS: Pair[] = [
  { fg: 'foreground', bg: 'background', min: TEXT },
  { fg: 'foreground', bg: 'card', min: TEXT },
  { fg: 'muted-foreground', bg: 'background', min: TEXT },
  { fg: 'muted-foreground', bg: 'card', min: TEXT },
  { fg: 'muted-foreground', bg: 'muted', min: TEXT },
  { fg: 'primary-foreground', bg: 'primary', min: TEXT },
  { fg: 'primary', bg: 'card', min: TEXT },
  { fg: 'destructive', bg: 'card', min: TEXT },
  { fg: 'destructive-foreground', bg: 'destructive', min: TEXT },
  { fg: 'success-text', bg: 'card', min: TEXT },
  // The Pulse of the board and of the home cards lies on the background (design D9).
  { fg: 'success-text', bg: 'background', min: TEXT },
  { fg: 'warning-text', bg: 'background', min: TEXT },
  { fg: 'destructive', bg: 'background', min: TEXT },
  // The columns of the velocity chart lie on the background.
  { fg: 'primary', bg: 'background', min: UI },
  ...ISSUE_TYPES.map((type) => ({ fg: `issue-${type}`, bg: 'card', min: UI })),
  ...ISSUE_TYPES.map((type) => ({ fg: `issue-${type}`, bg: 'background', min: UI })),
  { fg: 'warning-text', bg: 'warning-soft', min: TEXT },
  { fg: 'warning-text', bg: 'card', min: TEXT },
  { fg: 'warning-foreground', bg: 'warning', min: TEXT },
  ...LABEL_COLORS.map((color) => ({ fg: 'foreground', bg: `label-${color}`, min: TEXT })),
  ...AVATARS.map((bg) => ({ fg: 'white', bg, min: TEXT })),
  { fg: 'ring', bg: 'background', min: UI },
  { fg: 'border-strong', bg: 'card', min: UI },
  // Red text on its soft surface: badges, destructive buttons, the blocker banner.
  { fg: 'destructive', bg: 'destructive-soft', min: TEXT },
  { fg: 'input', bg: 'card', min: UI },
  { fg: 'input', bg: 'background', min: UI },
  { fg: 'ring', bg: 'card', min: UI },
  { fg: 'ring', bg: 'muted', min: UI },
];

function parseBlock(source: string, selector: string): Tokens {
  const start = source.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`Block ${selector} not found in styles.css`);
  const body = source.slice(source.indexOf('{', start) + 1, source.indexOf('}', start));
  const tokens: Tokens = {};
  for (const match of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]!] = match[2]!.trim();
  }
  return tokens;
}

function themeTokens(source: string, theme: Theme): Tokens {
  const root = parseBlock(source, ':root');
  return theme === 'light' ? root : { ...root, ...parseBlock(source, '.dark') };
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Expected a 6-digit hex color, got "${hex}"`);
  const [r, g, b] = [1, 3, 5].map((i) => channel(Number.parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(fg: string, bg: string): number {
  const [light, dark] = [luminance(fg), luminance(bg)].toSorted((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Returns one message per failing pair, naming the theme, the pair and the contrast. */
function findFailures(source: string): string[] {
  const failures: string[] = [];
  for (const theme of ['light', 'dark'] as const) {
    const tokens = themeTokens(source, theme);
    const resolve = (name: string) => (name === 'white' ? '#FFFFFF' : tokens[name]);
    for (const { fg, bg, min } of COMMON_PAIRS) {
      const fgColor = resolve(fg);
      const bgColor = resolve(bg);
      if (!fgColor || !bgColor) {
        failures.push(`${theme}: ${fg}/${bg} is missing a token`);
        continue;
      }
      const ratio = contrast(fgColor, bgColor);
      if (ratio < min) {
        failures.push(`${theme}: ${fg} on ${bg} has contrast ${ratio.toFixed(2)}:1, need ${min}:1`);
      }
    }
  }
  return failures;
}

describe('theme tokens contrast', () => {
  it('passes WCAG AA for every pair in the light and dark themes', () => {
    expect(findFailures(css)).toEqual([]);
  });

  it('fails and names the theme, the pair and the contrast when secondary text is too light', () => {
    const broken = css.replace(/--muted-foreground:\s*#6B6A64;/i, '--muted-foreground: #8B8A84;');
    expect(broken).not.toBe(css);

    const failures = findFailures(broken);

    expect(failures).toContain(
      'light: muted-foreground on background has contrast 3.17:1, need 4.5:1',
    );
  });
});
