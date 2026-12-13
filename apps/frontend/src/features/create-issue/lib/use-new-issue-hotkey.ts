import { useEffect, useEffectEvent } from 'react';

const TEXT_TARGET = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"]';

/**
 * Calls `onOpen` when the user presses `N` without modifiers outside a text field and a dialog.
 * It checks `event.code`, so the key works in any keyboard layout (on the Russian one it is «Т»).
 * @param onOpen Called after `preventDefault`, so the letter does not land in the opened field.
 * @param enabled The hotkey is off when false.
 */
export function useNewIssueHotkey(onOpen: () => void, enabled: boolean) {
  const open = useEffectEvent(onOpen);

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.code !== 'KeyN' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      if (event.target instanceof Element && event.target.closest(TEXT_TARGET)) return;
      if (document.querySelector(OPEN_DIALOG)) return;
      event.preventDefault();
      open();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
