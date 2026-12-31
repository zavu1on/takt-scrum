import { useRef } from 'react';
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

/** The dialog «Командная палитра» of the pages of an organization and its `Ctrl/Cmd+K`. */
export function CommandPalette({ organization, projectKey, onNewIssue }: CommandPaletteProps) {
  const { t } = useTranslation('palette');
  const { isOpen, setOpen, triggerRef } = useCommandPalette();
  useHotkey('mod+k', () => setOpen(true));

  // The dialog has no trigger of its own, so Radix gives the focus back to nothing on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const chosenRef = useRef<PaletteAction | null>(null);

  function choose(command: PaletteAction) {
    chosenRef.current = command;
    setOpen(false);
    if (!command.returnsFocus) command.run();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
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
          // After a move to another page that page places the focus itself.
          if (chosen && !chosen.returnsFocus) return;
          const previous = returnFocusRef.current;
          // The narrow search of the header collapses when it loses the focus.
          (previous?.isConnected ? previous : triggerRef.current)?.focus();
          chosen?.run();
        }}
        // The dispatcher is silent under a dialog, so the second press is caught here.
        onKeyDown={(event) => {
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
          organization={organization}
          projectKey={projectKey}
          onNewIssue={onNewIssue}
          onChoose={choose}
        />
      </DialogContent>
    </Dialog>
  );
}
