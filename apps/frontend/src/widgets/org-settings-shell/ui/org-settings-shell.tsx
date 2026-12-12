import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router';
import { canManage, useCurrentOrganization } from '@/entities/organization';
import { cn } from '@/shared/lib/utils';
import { OrgSettingsForbidden } from './org-settings-forbidden';

const SECTIONS = [
  { path: 'general', labelKey: 'settings.sections.general', managersOnly: false },
  { path: 'members', labelKey: 'settings.sections.members', managersOnly: false },
  { path: 'invitations', labelKey: 'settings.sections.invitations', managersOnly: true },
] as const;

/**
 * Frame of the organization settings. Like the profile settings, the navigation is a list on the
 * left from 768px and a row of tabs on narrower screens. A member sees no «Приглашения» and gets
 * «Недостаточно прав» at that address.
 */
export function OrgSettingsShell() {
  const { t } = useTranslation('organizations');
  const { organization } = useCurrentOrganization();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // On a narrow screen the row scrolls sideways, so the current tab is brought into view.
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [pathname]);

  if (!organization) return null;
  const isManager = canManage(organization.role);
  const sections = SECTIONS.filter((section) => isManager || !section.managersOnly);
  const isForbidden = SECTIONS.some(
    (section) =>
      section.managersOnly && !isManager && pathname.endsWith(`/settings/${section.path}`),
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
      <h1 className="font-display text-2xl font-bold">{t('settings.title')}</h1>
      <div className="flex flex-col gap-4 md:flex-row md:gap-8">
        <nav
          ref={navRef}
          aria-label={t('settings.navLabel')}
          className="sticky top-13 z-20 -mx-4 flex gap-1 overflow-x-auto border-b bg-background px-4 md:top-18 md:mx-0 md:w-44 md:shrink-0 md:flex-col md:self-start md:overflow-visible md:border-b-0 md:px-0 lg:w-50"
        >
          {sections.map(({ path, labelKey }) => (
            <NavLink
              key={path}
              to={`/o/${organization.slug}/settings/${path}`}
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
        <div
          className={cn(
            'min-w-0 flex-1 [view-transition-name:settings-content]',
            // The forms of «Основное» read better narrow, the tables of the other sections need room.
            pathname.endsWith('/settings/general') ? 'md:max-w-2xl' : 'md:max-w-3xl',
          )}
        >
          {isForbidden ? <OrgSettingsForbidden slug={organization.slug} /> : <Outlet />}
        </div>
      </div>
    </div>
  );
}
