import {
  PROJECT_ROLES,
  SCRUM_ROLES,
  type ProjectMemberResponse,
  type ProjectRole,
  type ScrumRole,
} from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { NO_SCRUM_ROLE, projectMemberErrorKey } from '@/entities/project';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { useChangeProjectMember } from '../api/use-change-project-member';

interface MemberSelectProps {
  organizationId: string;
  projectKey: string;
  member: Pick<ProjectMemberResponse, 'membershipId' | 'userId' | 'name' | 'role' | 'scrumRole'>;
  /** Makes the select fill the width of its container, as the cards of the table need. */
  fullWidth?: boolean;
}

function useChange({ organizationId, projectKey, member }: MemberSelectProps) {
  const { t } = useTranslation('projects');
  const change = useChangeProjectMember(organizationId, projectKey);
  return (changes: { role: ProjectRole } | { scrumRole: ScrumRole | null }) =>
    change.mutate(
      { membershipId: member.membershipId, userId: member.userId, changes },
      {
        onError: (error) =>
          toast.error(t(projectMemberErrorKey(error) as 'members.errors.lastLead')),
      },
    );
}

/** The role of a project member as a select. It saves the new value at once. */
export function ProjectRoleSelect(props: MemberSelectProps) {
  const { t } = useTranslation('projects');
  const change = useChange(props);
  return (
    <Select
      value={props.member.role}
      onValueChange={(role) => change({ role: role as ProjectRole })}
    >
      <SelectTrigger
        size="sm"
        className={props.fullWidth ? 'w-full' : 'w-32'}
        aria-label={t('members.roleOf', { name: props.member.name })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PROJECT_ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {t(`members.roles.${role}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The scrum role of a project member as a select, with «Без скрам-роли». It saves the new value at once. */
export function ScrumRoleSelect(props: MemberSelectProps) {
  const { t } = useTranslation('projects');
  const change = useChange(props);
  return (
    <Select
      value={props.member.scrumRole ?? NO_SCRUM_ROLE}
      onValueChange={(value) =>
        change({ scrumRole: value === NO_SCRUM_ROLE ? null : (value as ScrumRole) })
      }
    >
      <SelectTrigger
        size="sm"
        className={props.fullWidth ? 'w-full' : 'w-44'}
        aria-label={t('members.scrumRoleOf', { name: props.member.name })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_SCRUM_ROLE}>{t('members.noScrumRole')}</SelectItem>
        {SCRUM_ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {t(`members.scrumRoles.${role}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
