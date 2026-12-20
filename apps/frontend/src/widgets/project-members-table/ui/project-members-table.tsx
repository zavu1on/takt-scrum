import type { ProjectMemberResponse } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { hasProjectPermission, projectMembersQuery, projectQuery } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { AddProjectMemberDialog } from '@/features/add-project-member';
import { ProjectRoleSelect, ScrumRoleSelect } from '@/features/change-project-member';
import { RemoveProjectMemberButton } from '@/features/remove-project-member';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

interface ProjectMembersTableProps {
  organizationId: string;
  projectKey: string;
}

function MemberIdentity({ member, isSelf }: { member: ProjectMemberResponse; isSelf: boolean }) {
  const { t } = useTranslation('projects');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar user={{ id: member.userId, ...member }} decorative className="size-8 shrink-0" />
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="truncate font-medium">{member.name}</span>
        {isSelf && <span className="text-sm text-muted-foreground">{t('members.you')}</span>}
      </div>
    </div>
  );
}

function useScrumRoleLabel() {
  const { t } = useTranslation('projects');
  return (member: ProjectMemberResponse) =>
    member.scrumRole ? t(`members.scrumRoles.${member.scrumRole}`) : t('members.noScrumRoleShort');
}

function MembersSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

interface MemberListProps {
  organizationId: string;
  projectKey: string;
  members: ProjectMemberResponse[];
  userId: string;
  canManage: boolean;
}

function MemberRows({ organizationId, projectKey, members, userId, canManage }: MemberListProps) {
  const { t } = useTranslation('projects');
  const scrumRoleLabel = useScrumRoleLabel();
  return (
    <Table aria-label={t('members.tableLabel')}>
      <TableHeader>
        <TableRow>
          <TableHead>{t('members.columns.member')}</TableHead>
          <TableHead>{t('members.columns.email')}</TableHead>
          <TableHead>{t('members.columns.role')}</TableHead>
          <TableHead>{t('members.columns.scrumRole')}</TableHead>
          {canManage && (
            <TableHead className="w-12">
              <span className="sr-only">{t('members.columns.actions')}</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => (
          <TableRow key={member.membershipId}>
            <TableCell className="max-w-48">
              <MemberIdentity member={member} isSelf={member.userId === userId} />
            </TableCell>
            <TableCell className="max-w-56 truncate text-muted-foreground">
              {member.email}
            </TableCell>
            <TableCell>
              {canManage ? (
                <ProjectRoleSelect
                  organizationId={organizationId}
                  projectKey={projectKey}
                  member={member}
                />
              ) : (
                t(`members.roles.${member.role}`)
              )}
            </TableCell>
            <TableCell>
              {canManage ? (
                <ScrumRoleSelect
                  organizationId={organizationId}
                  projectKey={projectKey}
                  member={member}
                />
              ) : (
                scrumRoleLabel(member)
              )}
            </TableCell>
            {canManage && (
              <TableCell className="text-right">
                <RemoveProjectMemberButton
                  organizationId={organizationId}
                  projectKey={projectKey}
                  member={member}
                />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function MemberCards({ organizationId, projectKey, members, userId, canManage }: MemberListProps) {
  const { t } = useTranslation('projects');
  const scrumRoleLabel = useScrumRoleLabel();
  return (
    <ul aria-label={t('members.tableLabel')} className="flex flex-col gap-3">
      {members.map((member) => (
        <li key={member.membershipId}>
          <Card size="sm">
            <CardContent className="flex flex-col gap-3">
              <MemberIdentity member={member} isSelf={member.userId === userId} />
              <p className="truncate text-sm text-muted-foreground">{member.email}</p>
              {canManage ? (
                <div className="flex flex-col gap-2">
                  <ProjectRoleSelect
                    organizationId={organizationId}
                    projectKey={projectKey}
                    member={member}
                    fullWidth
                  />
                  <ScrumRoleSelect
                    organizationId={organizationId}
                    projectKey={projectKey}
                    member={member}
                    fullWidth
                  />
                  <RemoveProjectMemberButton
                    organizationId={organizationId}
                    projectKey={projectKey}
                    member={member}
                    variant="labeled"
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span>{t(`members.roles.${member.role}`)}</span>
                  <span className="text-muted-foreground">{scrumRoleLabel(member)}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/**
 * The members of a project as a table, or as cards below 768px, with the hint about implicit Leads.
 * Users with `manage_members` change roles, add and remove members. Others see plain text.
 */
export function ProjectMembersTable({ organizationId, projectKey }: ProjectMembersTableProps) {
  const { t } = useTranslation('projects');
  const { data: user } = useCurrentUser();
  const isWide = useMediaQuery('(min-width: 768px)');
  const members = useQuery(projectMembersQuery(organizationId, projectKey));
  const project = useQuery(projectQuery(organizationId, projectKey));
  const canManage = hasProjectPermission(project.data, 'manage_members');

  if (members.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-6">
        <p>{t('members.loadFailed')}</p>
        <Button type="button" variant="outline" onClick={() => void members.refetch()}>
          {t('members.retry')}
        </Button>
      </div>
    );
  }
  if (members.isPending || !user) return <MembersSkeleton />;

  const list: MemberListProps = {
    organizationId,
    projectKey,
    members: members.data,
    userId: user.id,
    canManage,
  };

  return (
    <div className="flex flex-col gap-3">
      {canManage && (
        <div className="flex justify-end">
          <AddProjectMemberDialog
            organizationId={organizationId}
            projectKey={projectKey}
            members={members.data}
          />
        </div>
      )}
      {isWide ? <MemberRows {...list} /> : <MemberCards {...list} />}
      <p className="text-sm text-muted-foreground">{t('members.implicitLeadsHint')}</p>
    </div>
  );
}
