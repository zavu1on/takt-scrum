import { useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { EmailVerification } from '@/features/email-verification';
import { HotkeysProvider } from '@/shared/lib/hotkeys';
import { AppHeader } from '@/widgets/app-header';
import { CommandPaletteProvider, CommandPaletteTrigger } from '@/widgets/command-palette';
import { HotkeyCheatSheet } from '@/widgets/hotkey-cheat-sheet';
import { NotificationCenter } from '@/widgets/notification-center';
import { OrgSidebarProvider, OrgSidebarTrigger } from '@/widgets/org-sidebar';

/** Layout of the signed-in pages: the header, the email verification banner and the page. */
export function AppLayout() {
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  return (
    <HotkeysProvider>
      <OrgSidebarProvider>
        <CommandPaletteProvider mainRef={mainRef}>
          <AppHeader
            leading={<OrgSidebarTrigger />}
            actions={
              <>
                <CommandPaletteTrigger />
                <NotificationCenter />
              </>
            }
            onOpenHotkeys={() => setCheatSheetOpen(true)}
          />
          <EmailVerification />
          {/* The palette gives it the focus after a move, so it has no outline of its own. */}
          <main ref={mainRef} className="outline-none">
            <Outlet />
          </main>
        </CommandPaletteProvider>
      </OrgSidebarProvider>
      <HotkeyCheatSheet open={cheatSheetOpen} onOpenChange={setCheatSheetOpen} />
    </HotkeysProvider>
  );
}
