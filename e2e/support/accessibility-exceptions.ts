/** A violation that is known and put off. `expectAccessible` fails when it no longer happens. */
export interface AccessibilityException {
  /** The id of the axe rule, for example `color-contrast`. */
  rule: string;
  /** The `screen` that the test gives to `expectAccessible`. */
  screen: string;
  /** Without it the entry covers both themes, and both must still have the violation. */
  theme?: 'light' | 'dark';
  /** The width of the viewport in pixels. Without it the entry covers every width. */
  width?: number;
  reason: string;
}

export const EXCEPTIONS: AccessibilityException[] = [];
