import type { IssueUser } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { projectMembersQuery } from '@/entities/project';
import { UserAvatar } from '@/entities/user';
import { Picker, PickerItem } from './picker';

interface AssigneePickerProps {
  organizationId: string;
  projectKey: string;
  /** The current assignee, `null` when nobody is assigned. */
  value: IssueUser | null;
  onChange: (assignee: IssueUser | null) => void;
  /** What the trigger shows. */
  children: ReactNode;
  /** The letter that opens the list. */
  hotkey?: string;
}

/**
 * The list of assignees: «Не назначено» and the project members who may work on issues, the Lead
 * and Member roles. A Viewer and an organization member outside the project cannot be assigned.
 */
export function AssigneePicker({
  organizationId,
  projectKey,
  value,
  onChange,
  children,
  hotkey,
}: AssigneePickerProps) {
  const { t } = useTranslation('issue');
  const { data: members = [] } = useQuery(projectMembersQuery(organizationId, projectKey));
  const candidates = members.filter((member) => member.role !== 'viewer');
  return (
    <Picker
      field={t('fields.assignee')}
      hotkey={hotkey}
      valueText={value?.name ?? t('empty.assignee')}
      searchLabel={t('assignee.search')}
      emptyText={t('assignee.empty')}
      items={(close) => (
        <>
          <PickerItem
            value="none"
            keywords={[t('empty.assignee')]}
            selected={value === null}
            onSelect={() => {
              close();
              if (value !== null) onChange(null);
            }}
          >
            {t('empty.assignee')}
          </PickerItem>
          {candidates.map((member) => (
            <PickerItem
              key={member.userId}
              value={member.userId}
              keywords={[member.name]}
              selected={member.userId === value?.userId}
              onSelect={() => {
                close();
                if (member.userId !== value?.userId) {
                  onChange({
                    userId: member.userId,
                    name: member.name,
                    avatarUrl: member.avatarUrl,
                  });
                }
              }}
            >
              <UserAvatar
                decorative
                className="size-5"
                user={{ id: member.userId, name: member.name, avatarUrl: member.avatarUrl }}
              />
              <span className="min-w-0 truncate">{member.name}</span>
            </PickerItem>
          ))}
        </>
      )}
    >
      {children}
    </Picker>
  );
}
