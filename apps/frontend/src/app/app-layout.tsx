import { Outlet } from 'react-router';
import { EmailVerification } from '@/features/email-verification';
import { AppHeader } from '@/widgets/app-header';

/** Layout of the signed-in pages: the header, the email verification banner and the page. */
export function AppLayout() {
  return (
    <>
      <AppHeader />
      <EmailVerification />
      <main>
        <Outlet />
      </main>
    </>
  );
}
