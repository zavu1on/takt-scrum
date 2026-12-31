import { Outlet } from 'react-router';
import { Toaster } from '@/shared/ui/sonner';
import { DocumentTitle } from './document-title';

/** Shell of every page: the page background and the place where toasts appear. */
export function RootLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <DocumentTitle />
      <Outlet />
      <Toaster />
    </div>
  );
}
