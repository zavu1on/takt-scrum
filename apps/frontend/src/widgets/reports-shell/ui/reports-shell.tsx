import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { cn } from '@/shared/lib/utils';

// The addresses are relative to the project. `end`: without it «Burndown» would stay current on
// the addresses under it.
const TABS = [
  { to: 'reports', end: true, labelKey: 'tabs.burndown' },
  { to: 'reports/velocity', end: false, labelKey: 'tabs.velocity' },
  { to: 'sprints', end: true, labelKey: 'tabs.sprints' },
] as const;

/** Frame of the reports: the heading, the tabs of the report views and the chosen view. */
export function ReportsShell() {
  const { t } = useTranslation('reports');
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
      <h2 className="font-display text-xl leading-tight font-bold">{t('title')}</h2>
      <nav aria-label={t('tabs.label')} className="flex gap-4 border-b">
        {TABS.map(({ to, end, labelKey }) => (
          <NavLink
            key={labelKey}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-1 pb-2 text-sm font-medium outline-none transition-colors duration-(--duration-micro) focus-visible:ring-3 focus-visible:ring-ring/50',
                isActive
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            {t(labelKey)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
