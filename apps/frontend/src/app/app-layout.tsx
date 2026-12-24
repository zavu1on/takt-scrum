import { Outlet } from 'react-router';
import { EmailVerification } from '@/features/email-verification';
import { AppHeader } from '@/widgets/app-header';
import { NotificationCenter } from '@/widgets/notification-center';
import { OrgSidebarProvider, OrgSidebarTrigger } from '@/widgets/org-sidebar';

/** Layout of the signed-in pages: the header, the email verification banner and the page. */
export function AppLayout() {
  return (
    <OrgSidebarProvider>
      <AppHeader leading={<OrgSidebarTrigger />} actions={<NotificationCenter />} />
      <EmailVerification />
      <main>
        <Outlet />
      </main>
    </OrgSidebarProvider>
  );
}
