import type { MemberResponse, OrganizationRole } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { canManageMember, filterMembers, membersQuery, type MemberFilter } from '@/entities/member';
import { RoleBadge, useCurrentOrganization } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { MemberRoleSelect } from '@/features/change-member-role';
import { RemoveMemberButton } from '@/features/remove-member';
import { formatDate } from '@/shared/lib/format-date';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Skeleton } from '@/shared/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

const ROLE_FILTERS: readonly OrganizationRole[] = ['owner', 'admin', 'member'];
const NO_FILTER: MemberFilter = { query: '', role: 'all' };

interface RowProps {
  member: MemberResponse;
  organizationId: string;
  isSelf: boolean;
  isManaged: boolean;
}

function MemberIdentity({
  member,
  isSelf,
  showEmail = false,
}: {
  member: MemberResponse;
  isSelf: boolean;
  /** Writes the email under the name, when the table has no column for it. */
  showEmail?: boolean;
}) {
  const { t } = useTranslation('organizations');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar user={{ id: member.userId, ...member }} decorative className="size-8 shrink-0" />
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium">{member.name}</span>
          {isSelf && (
            <span className="text-sm text-muted-foreground">{t('settings.members.you')}</span>
          )}
        </div>
        {showEmail && (
          <span className="truncate text-sm text-muted-foreground" title={member.email}>
            {member.email}
          </span>
        )}
      </div>
    </div>
  );
}

function RoleCell({ member, organizationId, isManaged }: RowProps) {
  return isManaged ? (
    <MemberRoleSelect organizationId={organizationId} member={member} />
  ) : (
    <RoleBadge role={member.role} />
  );
}

function MembersSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      {[0, 1, 2, 3, 4].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

function MemberRows({ rows, canManageAny }: { rows: RowProps[]; canManageAny: boolean }) {
  const { t, i18n } = useTranslation('organizations');
  // Between 768px and 1024px the settings column is narrow, so the email goes under the name.
  const hasEmailColumn = useMediaQuery('(min-width: 1024px)');
  return (
    <Table aria-label={t('settings.members.tableLabel')}>
      <TableHeader>
        <TableRow>
          <TableHead>{t('settings.members.columns.member')}</TableHead>
          {hasEmailColumn && <TableHead>{t('settings.members.columns.email')}</TableHead>}
          <TableHead>{t('settings.members.columns.role')}</TableHead>
          <TableHead>{t('settings.members.columns.joined')}</TableHead>
          {canManageAny && (
            <TableHead className="w-12">
              <span className="sr-only">{t('settings.members.columns.actions')}</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.member.membershipId}>
            <TableCell className="max-w-40 lg:max-w-52">
              <MemberIdentity member={row.member} isSelf={row.isSelf} showEmail={!hasEmailColumn} />
            </TableCell>
            {hasEmailColumn && (
              <TableCell className="max-w-48 truncate text-muted-foreground">
                {row.member.email}
              </TableCell>
            )}
            <TableCell>
              <RoleCell {...row} />
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">
              {formatDate(row.member.joinedAt, i18n.language)}
            </TableCell>
            {canManageAny && (
              <TableCell>
                {row.isManaged && (
                  <RemoveMemberButton organizationId={row.organizationId} member={row.member} />
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function MemberCards({ rows }: { rows: RowProps[] }) {
  const { t, i18n } = useTranslation('organizations');
  return (
    <ul aria-label={t('settings.members.tableLabel')} className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.member.membershipId}>
          <Card size="sm">
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <MemberIdentity member={row.member} isSelf={row.isSelf} />
                {row.isManaged && (
                  <RemoveMemberButton organizationId={row.organizationId} member={row.member} />
                )}
              </div>
              <p className="truncate text-sm text-muted-foreground">{row.member.email}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <RoleCell {...row} />
                <span className="text-sm whitespace-nowrap text-muted-foreground">
                  {t('settings.members.joined', {
                    date: formatDate(row.member.joinedAt, i18n.language),
                  })}
                </span>
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function InviteTeam({ slug }: { slug: string }) {
  const { t } = useTranslation('organizations');
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center">
      <h3 className="font-medium">{t('settings.members.alone.title')}</h3>
      <Button asChild>
        <Link to={`/o/${slug}/settings/invitations`}>
          <UserPlus data-icon="inline-start" />
          {t('settings.members.alone.invite')}
        </Link>
      </Button>
    </div>
  );
}

/**
 * The «Участники» section: search, a role filter and the members as a table, or as cards below 768px.
 * The role select and the remove action appear only in rows the viewer manages.
 * A lone member sees «Пригласите команду» instead of the search and the filter.
 */
export function MembersTable() {
  const { t } = useTranslation('organizations');
  const { organization } = useCurrentOrganization();
  const { data: user } = useCurrentUser();
  const isWide = useMediaQuery('(min-width: 768px)');
  const [filter, setFilter] = useState<MemberFilter>(NO_FILTER);
  const members = useQuery({ ...membersQuery(organization?.id ?? ''), enabled: !!organization });

  if (!organization || !user || members.isPending) return <MembersSkeleton />;
  if (members.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-6">
        <p>{t('settings.members.loadFailed')}</p>
        <Button type="button" variant="outline" onClick={() => void members.refetch()}>
          {t('settings.members.retry')}
        </Button>
      </div>
    );
  }

  const viewer = { role: organization.role, userId: user.id };
  // A lone member has nothing to search, and an earlier search must not hide their row.
  const isAlone = members.data.length === 1;
  const visible = isAlone ? members.data : filterMembers(members.data, filter);
  const rows = visible.map((member) => ({
    member,
    organizationId: organization.id,
    isSelf: member.userId === user.id,
    isManaged: canManageMember(viewer, member),
  }));
  const canManageAny = members.data.some((member) => canManageMember(viewer, member));

  return (
    <div className="flex flex-col gap-4">
      {!isAlone && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              className="pl-8"
              aria-label={t('settings.members.searchLabel')}
              placeholder={t('settings.members.searchPlaceholder')}
              value={filter.query}
              onChange={(event) => setFilter({ ...filter, query: event.target.value })}
            />
          </div>
          <Select
            value={filter.role}
            onValueChange={(role) => setFilter({ ...filter, role: role as MemberFilter['role'] })}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label={t('settings.members.roleFilter')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('settings.members.allRoles')}</SelectItem>
              {ROLE_FILTERS.map((role) => (
                <SelectItem key={role} value={role}>
                  {t(`roles.${role}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <p className="font-medium">{t('settings.members.empty')}</p>
          <Button type="button" variant="outline" onClick={() => setFilter(NO_FILTER)}>
            {t('settings.members.resetFilters')}
          </Button>
        </div>
      ) : isWide ? (
        <MemberRows rows={rows} canManageAny={canManageAny} />
      ) : (
        <MemberCards rows={rows} />
      )}
      {isAlone && <InviteTeam slug={organization.slug} />}
    </div>
  );
}
