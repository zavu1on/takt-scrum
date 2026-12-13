import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { SwitchLocale } from '@/features/switch-locale';
import { Card, CardContent } from '@/shared/ui/card';
import { Logo } from '@/shared/ui/logo';
import { ThemeToggle } from './theme-toggle';

/** Resting pulse line for the brand panel. It is decoration, so it is hidden from assistive technology. */
function PulseLine() {
  return (
    <svg
      viewBox="0 0 320 48"
      className="h-12 w-full max-w-xs text-pulse"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M0 24 H120 L134 8 L152 40 L166 24 H320"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Layout of the sign-in, sign-up and recovery pages: a brand panel from 1024px and the form card. */
export function GuestLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-[45%] flex-col justify-between bg-secondary p-12 lg:flex">
        <Logo />
        <div className="flex flex-col gap-6">
          <p className="font-display text-4xl leading-tight font-bold">{t('brand.tagline')}</p>
          <PulseLine />
        </div>
        <span aria-hidden="true" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:justify-end">
          <Logo className="lg:hidden" />
          <div className="flex items-center gap-2">
            <SwitchLocale />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-8 sm:items-center sm:pt-0">
          <Card className="w-full animate-in fade-in slide-in-from-bottom-2 duration-(--duration-panel) ease-(--ease-soft) [view-transition-name:guest-card] sm:max-w-100">
            <CardContent className="flex flex-col gap-4">
              <Outlet />
            </CardContent>
          </Card>
        </main>
      </div>
    </div>
  );
}
