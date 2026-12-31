import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { useRecordOrganizationVisit } from '@/features/record-organization-visit';
import { OrgNotFoundPage } from '@/pages/org-not-found';
import { CommandPalette } from '@/widgets/command-palette';
import { OrganizationSwitcher } from '@/widgets/organization-switcher';
import { OrgSidebar, OrgSidebarSkeleton, useOpenOrgSidebar } from '@/widgets/org-sidebar';
import { ProjectHotkeys, useProjectNavigation } from '@/widgets/project-hotkeys';
import { useHotkey } from '@/shared/lib/hotkeys';
import { Skeleton } from '@/shared/ui/skeleton';

/** Layout of `/o/:orgSlug/*`: finds the organization by slug, records the visit and shows the page. */
export function OrganizationLayout() {
  const { organization, isPending } = useCurrentOrganization();
  useRecordOrganizationVisit(organization?.id);

  // The menu is open for one address only, so it does not come back after a navigation.
  const { pathname } = useLocation();
  const [switcherPath, setSwitcherPath] = useState<string | null>(null);
  if (switcherPath !== null && switcherPath !== pathname) setSwitcherPath(null);
  const setSwitcherOpen = (open: boolean) => setSwitcherPath(open ? pathname : null);
  const openSidebar = useOpenOrgSidebar();
  const navigation = useProjectNavigation();
  useHotkey('o', () => openSidebar(() => setSwitcherOpen(true)), {
    enabled: Boolean(organization),
  });

  if (isPending) {
    return (
      <div className="flex">
        <OrgSidebarSkeleton />
        <div aria-busy="true" className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-6">
            <Skeleton className="h-10 w-2/3 max-w-md" />
          </div>
        </div>
      </div>
    );
  }
  if (!organization) return <OrgNotFoundPage />;
  return (
    <div className="flex">
      <OrgSidebar
        switcher={
          <OrganizationSwitcher open={switcherPath === pathname} onOpenChange={setSwitcherOpen} />
        }
      />
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
      <ProjectHotkeys navigation={navigation} />
      <CommandPalette
        organization={organization}
        projectKey={navigation.currentKey}
        onNewIssue={navigation.canCreateIssue ? () => navigation.open('newIssue') : undefined}
      />
    </div>
  );
}
