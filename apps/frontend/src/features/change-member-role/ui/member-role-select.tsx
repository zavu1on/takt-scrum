import { ASSIGNABLE_ROLES, type AssignableRole, type MemberResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiRequestError } from '@/shared/api/http';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { useChangeMemberRole } from '../api/use-change-member-role';

/** The role of a manageable member as a select. The row shows the new role as soon as the server accepts it. */
export function MemberRoleSelect({
  organizationId,
  member,
}: {
  organizationId: string;
  member: Pick<MemberResponse, 'membershipId' | 'name' | 'role'>;
}) {
  const { t } = useTranslation('organizations');
  const change = useChangeMemberRole(organizationId);

  function onChange(role: AssignableRole) {
    change.mutate(
      { membershipId: member.membershipId, role },
      { onError: (error) => toast.error(toErrorText(error)) },
    );
  }

  function toErrorText(error: unknown): string {
    if (error instanceof ApiRequestError) {
      if (error.apiError.code === 'OWNER_ROLE_LOCKED') return t('settings.members.ownerLocked');
      if (error.apiError.code === 'FORBIDDEN_ROLE') return t('settings.members.roleForbidden');
    }
    return t('settings.members.roleFailed');
  }

  return (
    <Select
      value={member.role}
      onValueChange={(role) => onChange(role as AssignableRole)}
      disabled={change.isPending}
    >
      <SelectTrigger
        size="sm"
        className="w-42"
        aria-label={t('settings.members.roleOf', { name: member.name })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ASSIGNABLE_ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {t(`roles.${role}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
