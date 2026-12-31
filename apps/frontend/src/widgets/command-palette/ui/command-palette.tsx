import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { matchesHotkey, useHotkey } from '@/shared/lib/hotkeys';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui/dialog';
import type { PaletteAction } from '../model/commands';
import { useCommandPalette } from './command-palette-provider';
import { PaletteCommands } from './palette-commands';

interface CommandPaletteProps {
  organization: { id: string; slug: string };
  /** The current project. Undefined outside a project and for a project that does not exist. */
  projectKey?: string;
  /** Creates an issue. Undefined when the user may not do it in the current project. */
  onNewIssue?: () => void;
}

/**
 * Gives the focus to the main area. It can hold the focus only until it loses it or gets a press of
 * a pointer. With a permanent `tabindex` a click on plain text would focus it, and then `Tab` would
 * start from the top of the area, not from the clicked place.
 */
function focusMainArea(main: HTMLElement) {
  const release = () => {
    main.removeAttribute('tabindex');
    main.removeEventListener('blur', release);
    main.removeEventListener('pointerdown', release);
  };
  main.tabIndex = -1;
  main.addEventListener('blur', release);
  // Before the default action of the press, which looks for something to focus.
  main.addEventListener('pointerdown', release);
  main.focus({ preventScroll: true });
}

/** The dialog «Командная палитра» of the pages of an organization and its `Ctrl/Cmd+K`. */
export function CommandPalette({ organization, projectKey, onNewIssue }: CommandPaletteProps) {
  const { t } = useTranslation('palette');
  const { isOpen, opening, setOpen, triggerRef, mainRef } = useCommandPalette();
  useHotkey('mod+k', () => setOpen(true));

  // The dialog has no trigger of its own, so Radix gives the focus back to nothing on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const chosenRef = useRef<PaletteAction | null>(null);

  // Radix keeps the closed content until its animation ends. Opened again in that time, the content
  // stays, so Radix runs neither `onOpenAutoFocus` nor `onCloseAutoFocus` for it.
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A usual opening has no content yet.
    const content = contentRef.current;
    if (!content) return;
    const chosen = chosenRef.current;
    chosenRef.current = null;
    const active = document.activeElement as HTMLElement | null;
    // The previous element stays, unless the focus went somewhere after the choice.
    if (active && active !== document.body && !content.contains(active)) {
      returnFocusRef.current = active;
    } else if (chosen && !chosen.returnsFocus) {
      returnFocusRef.current = mainRef.current;
    }
    // The theme was waiting for the closing that does not happen now. «Новая задача» is dropped:
    // it would open under the palette, and the user has just asked for the palette again.
    if (chosen?.returnsFocus && !chosen.opensOverPage) chosen.run();
    content.querySelector<HTMLInputElement>('[cmdk-input]')?.focus();
  }, [opening, mainRef]);

  function choose(command: PaletteAction) {
    // The closing content still gets a second `Enter` or click.
    if (!isOpen) return;
    chosenRef.current = command;
    setOpen(false);
    if (!command.returnsFocus) command.run();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
        ref={contentRef}
        showCloseButton={false}
        className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 gap-0 p-1 sm:top-[15%] sm:max-w-lg"
        // The focus is still where it was before the dialog.
        onOpenAutoFocus={() => {
          returnFocusRef.current = document.activeElement as HTMLElement | null;
          chosenRef.current = null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const chosen = chosenRef.current;
          if (chosen && !chosen.returnsFocus) {
            // The content is gone by now. A card or a field may have taken the focus already.
            if (document.activeElement === document.body && mainRef.current) {
              focusMainArea(mainRef.current);
            }
            return;
          }
          const previous = returnFocusRef.current;
          // The narrow search of the header collapses when it loses the focus.
          const target = previous?.isConnected ? previous : triggerRef.current;
          // The main area lost its `tabindex` when the palette took the focus from it.
          if (target && target === mainRef.current) focusMainArea(target);
          else target?.focus();
          chosen?.run();
        }}
        // The dispatcher is silent under a dialog, so the second press is caught here.
        onKeyDown={(event) => {
          // The closing content leaves `Ctrl+K` to the dispatcher, which opens the palette again.
          if (!isOpen) return;
          // Radix closes the dialog on `Esc`, but not right after it opens over the card of an
          // issue: its listener may not be attached yet, or the card has prevented the default.
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            setOpen(false);
            return;
          }
          if (!matchesHotkey(event.nativeEvent, 'mod+k', { allowRepeat: true })) return;
          // A held key repeats. The browser must not take it, and it must not close the palette.
          event.preventDefault();
          if (!event.repeat) setOpen(false);
        }}
      >
        <DialogTitle className="sr-only">{t('title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('description')}</DialogDescription>
        <PaletteCommands
          key={opening}
          organization={organization}
          projectKey={projectKey}
          onNewIssue={onNewIssue}
          onChoose={choose}
        />
      </DialogContent>
    </Dialog>
  );
}
