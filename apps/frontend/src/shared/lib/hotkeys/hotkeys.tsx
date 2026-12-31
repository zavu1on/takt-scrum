import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/** One key, like `'n'` or `'?'`, or a sequence of two keys, like `['g', 'b']`. */
export type HotkeyKeys = string | readonly [string, string];

const TEXT_TARGET = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const STORAGE_KEY = 'takt-hotkeys';
const SEQUENCE_TIMEOUT_MS = 1500;
// Pressed alone they do not end the wait for the second key.
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

// Radix popovers are dialogs, so lists of properties and filters need no code of their own.
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether a modal dialog, a menu or a list is open. The card of an issue does not count. */
function hasBlockingLayer() {
  return Array.from(document.querySelectorAll(LAYER)).some(
    (layer) =>
      !layer.matches('[data-hotkeys-passthrough]') && !layer.closest('[data-state="closed"]'),
  );
}

/** Whether the event belongs to someone else: a text field, the browser or another listener. */
function isTaken(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return true;
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  if (event.target instanceof Element && event.target.closest(TEXT_TARGET)) return true;
  return hasBlockingLayer();
}

/**
 * Reads the key in any keyboard layout. A Latin letter is taken as printed, any other letter by the
 * place of the key, so `N` works on the Russian layout. Punctuation is not read by its place, because
 * on Dvorak `.` sits where `E` is. The Russian layout prints `.` and `,` on the
 * key of `/` and `?`, and the user presses it by the label.
 * @returns The name the key is registered under, or `null` when it cannot be a hotkey.
 */
function readKey(event: KeyboardEvent): string | null {
  if (event.key === '/' || event.key === '?') return event.key;
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase();
  if (event.code === 'Slash') return event.shiftKey ? '?' : '/';
  if (!/^\p{L}$/u.test(event.key)) return null;
  return /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase() ?? null;
}

type Register = (keys: string, handler: () => void) => () => void;
/** Stops the dispatcher until the returned function is called. */
type Pause = () => () => void;

interface HotkeysSetting {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

const HotkeysContext = createContext<
  (HotkeysSetting & { register: Register; pause: Pause }) | null
>(null);

/** Holds the registry of hotkeys and the only `keydown` listener of the app. */
export function HotkeysProvider({ children }: { children: ReactNode }) {
  const [registry] = useState(() => new Map<string, (() => void)[]>());
  const [register] = useState(() => (keys: string, handler: () => void) => {
    registry.set(keys, [...(registry.get(keys) ?? []), handler]);
    return () => {
      const rest = (registry.get(keys) ?? []).filter((other) => other !== handler);
      if (rest.length > 0) registry.set(keys, rest);
      else registry.delete(keys);
    };
  });
  // One token for each active pause, so one user does not end the pause of another.
  const [pauses] = useState(() => new Set<object>());
  const [pause] = useState(() => () => {
    const token = {};
    pauses.add(token);
    return () => void pauses.delete(token);
  });
  // WCAG 2.1.4 asks for a way to turn single-letter keys off. The choice stays in this browser.
  const [enabled, setEnabledState] = useState(() => localStorage.getItem(STORAGE_KEY) !== 'off');
  const value = useMemo(
    () => ({
      register,
      pause,
      enabled,
      setEnabled(next: boolean) {
        if (next) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, 'off');
        setEnabledState(next);
      },
    }),
    [register, pause, enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    // The first key of a sequence while the second one is awaited.
    let prefix: string | null = null;
    let timer: ReturnType<typeof setTimeout>;

    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || MODIFIER_KEYS.has(event.key)) return;
      const first = prefix;
      prefix = null;
      clearTimeout(timer);
      if (pauses.size > 0 || isTaken(event)) return;
      const key = readKey(event);
      if (key === null) return;
      const isLetter = /^[a-z]$/.test(key);
      if (first !== null && isLetter) {
        // The letter belongs to the sequence, even when there is no such sequence.
        event.preventDefault();
        if (!event.shiftKey) registry.get(`${first} ${key}`)?.at(-1)?.();
        return;
      }
      // A letter with `Shift` is not a hotkey.
      if (event.shiftKey && isLetter) return;
      const handler = registry.get(key)?.at(-1);
      if (handler) {
        event.preventDefault();
        handler();
      } else if ([...registry.keys()].some((keys) => keys.startsWith(`${key} `))) {
        event.preventDefault();
        prefix = key;
        timer = setTimeout(() => (prefix = null), SEQUENCE_TIMEOUT_MS);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      clearTimeout(timer);
    };
  }, [enabled, registry, pauses]);

  return <HotkeysContext value={value}>{children}</HotkeysContext>;
}

function useHotkeys() {
  const context = use(HotkeysContext);
  if (!context) throw new Error('The hotkey hooks must be used within HotkeysProvider');
  return context;
}

/** Whether the hotkeys are on, for the cheat sheet and for the hints about the keys. */
export function useHotkeysSetting(): HotkeysSetting {
  const { enabled, setEnabled } = useHotkeys();
  return { enabled, setEnabled };
}

/**
 * Registers a hotkey while the component is mounted. The last registration of the same keys wins.
 * @param handler Called after `preventDefault`, so the letter does not land in a field it opens.
 * @param options.enabled The hotkey is not registered when false.
 */
export function useHotkey(
  keys: HotkeyKeys,
  handler: () => void,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { register } = useHotkeys();
  const run = useEffectEvent(handler);
  const id = typeof keys === 'string' ? keys : keys.join(' ');

  useEffect(() => {
    if (!enabled) return;
    return register(id, () => run());
  }, [enabled, id, register]);
}

/**
 * Keeps all hotkeys silent while `paused` is true, like during a drag with the keyboard. Does nothing
 * without `HotkeysProvider`, where there are no hotkeys to pause.
 */
export function usePauseHotkeys(paused: boolean) {
  const pause = use(HotkeysContext)?.pause;

  useEffect(() => {
    if (paused) return pause?.();
  }, [paused, pause]);
}
