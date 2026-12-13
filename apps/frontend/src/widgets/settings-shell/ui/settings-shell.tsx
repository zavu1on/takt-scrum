import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router';
import { cn } from '@/shared/lib/utils';

const SECTIONS = [
  { path: '/me/profile', labelKey: 'settings.sections.profile' },
  { path: '/me/appearance', labelKey: 'settings.sections.appearance' },
  { path: '/me/security', labelKey: 'settings.sections.security' },
  { path: '/me/account', labelKey: 'settings.sections.account' },
] as const;

/**
 * Frame of the settings pages. The navigation is a list on the left from 768px and a row of tabs
 * under the header on narrower screens. It is one element, and only the styles change.
 */
export function SettingsShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // On a narrow screen the row scrolls sideways, so the current tab is brought into view.
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [pathname]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="font-display text-2xl font-bold">{t('settings.title')}</h1>
      <div className="flex flex-col gap-4 md:flex-row md:gap-8">
        <nav
          ref={navRef}
          aria-label={t('settings.navLabel')}
          className="sticky top-13 z-20 -mx-4 flex gap-1 overflow-x-auto border-b bg-background px-4 md:top-18 md:mx-0 md:w-44 md:shrink-0 md:flex-col md:self-start md:overflow-visible md:border-b-0 md:px-0 lg:w-50"
        >
          {SECTIONS.map(({ path, labelKey }) => (
            <NavLink
              key={path}
              to={path}
              viewTransition
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-md border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-(--duration-micro) focus-visible:ring-3 focus-visible:ring-ring/50 md:border-b-0 md:border-l-2 md:rounded-l-none',
                  isActive
                    ? 'border-primary text-foreground md:bg-accent'
                    : 'border-transparent text-muted-foreground hover:text-foreground md:hover:bg-accent/60',
                )
              }
            >
              {t(labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0 flex-1 md:max-w-2xl [view-transition-name:settings-content]">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
