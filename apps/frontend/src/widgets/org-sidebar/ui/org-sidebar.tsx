import type { OrganizationRole } from '@takt/contracts';
import { Home, Menu, Settings } from 'lucide-react';
import {
  createContext,
  use,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useMatch } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { SidebarProjects } from './sidebar-projects';
import { cn } from '@/shared/lib/utils';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import { Button } from '@/shared/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/ui/sheet';

/** From this width the sidebar stays on the page, below it opens over the page. */
const WIDE_SCREEN = '(min-width: 1024px)';

interface SidebarState {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  /** Runs once, when the sidebar has opened over the page and taken the focus. */
  afterOpenRef: RefObject<(() => void) | null>;
}

const SidebarContext = createContext<SidebarState | null>(null);

function useSidebarState(): SidebarState {
  const state = use(SidebarContext);
  if (!state) throw new Error('OrgSidebar parts must be rendered inside OrgSidebarProvider');
  return state;
}

/** Keeps the open state of the narrow-screen sidebar for the menu button and the sidebar itself. */
export function OrgSidebarProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // The sheet is open for one address only, so any navigation closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const afterOpenRef = useRef<(() => void) | null>(null);
  const value = useMemo<SidebarState>(
    () => ({
      isOpen: openPath === pathname,
      setOpen: (open) => setOpenPath(open ? pathname : null),
      afterOpenRef,
    }),
    [openPath, pathname],
  );
  return <SidebarContext value={value}>{children}</SidebarContext>;
}

/**
 * Opens the sidebar over the page, and then runs `onReady`. On a wide screen the sidebar is on the
 * page already, so `onReady` runs at once.
 */
export function useOpenOrgSidebar(): (onReady: () => void) => void {
  const isWide = useMediaQuery(WIDE_SCREEN);
  const { setOpen, afterOpenRef } = useSidebarState();
  return (onReady) => {
    if (isWide) {
      onReady();
      return;
    }
    // A layer that mounts together with the sheet would lose the focus to it.
    afterOpenRef.current = onReady;
    setOpen(true);
  };
}

/** The menu button of the header. It shows only on a narrow screen of an organization page. */
export function OrgSidebarTrigger() {
  const { t } = useTranslation('organizations');
  const { organization } = useCurrentOrganization();
  // `:orgSlug` also appears in wizard addresses, but only `/o/:orgSlug/*` pages have the sidebar.
  const isOrganizationPage = useMatch('/o/:orgSlug/*') !== null;
  const isWide = useMediaQuery(WIDE_SCREEN);
  const { isOpen, setOpen } = useSidebarState();

  if (!isOrganizationPage || !organization || isWide) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t('sidebar.menu')}
      aria-expanded={isOpen}
      onClick={() => setOpen(true)}
    >
      <Menu />
    </Button>
  );
}

type NavItemKey = 'sidebar.home' | 'sidebar.settings';

function SidebarNavItem({
  to,
  labelKey,
  Icon,
  end,
}: {
  to: string;
  labelKey: NavItemKey;
  Icon: ComponentType;
  end: boolean;
}) {
  const { t } = useTranslation('organizations');
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex h-9 items-center gap-2 rounded-md px-2.5 text-sm font-medium outline-none transition-colors duration-(--duration-micro) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4',
          isActive ? 'bg-muted text-foreground' : 'text-muted-foreground',
        )
      }
    >
      <Icon />
      {t(labelKey)}
    </NavLink>
  );
}

function SidebarContent({
  organization,
  switcher,
}: {
  organization: { id: string; slug: string; role: OrganizationRole };
  switcher?: ReactNode;
}) {
  const { t } = useTranslation('organizations');
  const { setOpen } = useSidebarState();
  const base = `/o/${organization.slug}`;
  return (
    <div className="flex flex-col gap-4 p-2">
      {switcher}
      <nav aria-label={t('sidebar.navLabel')} className="flex flex-col gap-4">
        <SidebarNavItem to={base} labelKey="sidebar.home" Icon={Home} end />
        {/* The key closes the open «Новый проект» dialog when the organization changes. */}
        <SidebarProjects
          key={organization.id}
          organization={organization}
          onNavigate={() => setOpen(false)}
        />
        <SidebarNavItem
          to={`${base}/settings`}
          labelKey="sidebar.settings"
          Icon={Settings}
          end={false}
        />
      </nav>
    </div>
  );
}

/**
 * The sidebar of an organization page: the switcher and the navigation.
 * @param switcher The organization switcher, composed by the page layout.
 */
export function OrgSidebar({ switcher }: { switcher?: ReactNode }) {
  const { t } = useTranslation('organizations');
  const { organization } = useCurrentOrganization();
  const isWide = useMediaQuery(WIDE_SCREEN);
  const { isOpen, setOpen, afterOpenRef } = useSidebarState();

  if (!organization) return null;
  const content = <SidebarContent organization={organization} switcher={switcher} />;

  if (isWide) {
    return (
      <aside className="sticky top-13 h-[calc(100dvh-3.25rem)] w-60 shrink-0 overflow-y-auto border-r md:top-14 md:h-[calc(100dvh-3.5rem)]">
        {content}
      </aside>
    );
  }
  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetContent
        side="left"
        className="pt-10"
        onOpenAutoFocus={() => {
          afterOpenRef.current?.();
          afterOpenRef.current = null;
        }}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{t('sidebar.title')}</SheetTitle>
          <SheetDescription>{t('sidebar.title')}</SheetDescription>
        </SheetHeader>
        {content}
      </SheetContent>
    </Sheet>
  );
}
