import { useState } from 'react';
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
  return (
    <HotkeysProvider>
      <OrgSidebarProvider>
        <CommandPaletteProvider>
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
          <main>
            <Outlet />
          </main>
        </CommandPaletteProvider>
      </OrgSidebarProvider>
      <HotkeyCheatSheet open={cheatSheetOpen} onOpenChange={setCheatSheetOpen} />
    </HotkeysProvider>
  );
}
