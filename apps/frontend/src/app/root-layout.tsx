import { Outlet } from 'react-router';
import { ThemeToggle } from './theme-toggle';

export function RootLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-4 py-2">
        <span className="text-lg font-semibold">Takt</span>
        <ThemeToggle />
      </header>
      <main className="p-4">
        <Outlet />
      </main>
    </div>
  );
}
