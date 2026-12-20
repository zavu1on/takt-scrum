import type { IssueEpic } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { backlogQuery, IssueTypeIcon } from '@/entities/issue';
import { Picker, PickerItem } from './picker';

interface EpicPickerProps {
  organizationId: string;
  projectKey: string;
  /** The current epic, `null` when the issue has none. */
  value: IssueEpic | null;
  onChange: (epic: IssueEpic | null) => void;
  /** What the trigger shows. */
  children: ReactNode;
}

/**
 * The list of epics: «Без эпика» and the epics of the project. The epics come from the cached
 * backlog, so no extra request is needed.
 */
export function EpicPicker({
  organizationId,
  projectKey,
  value,
  onChange,
  children,
}: EpicPickerProps) {
  const { t } = useTranslation('issue');
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const epics = (data?.sections ?? [])
    .flatMap((section) => section.issues)
    .filter((issue) => issue.type === 'epic');
  const text = value ? `${value.key} ${value.title}` : t('empty.epic');
  return (
    <Picker
      field={t('fields.epic')}
      valueText={text}
      searchLabel={t('epic.search')}
      emptyText={t('epic.empty')}
      items={(close) => (
        <>
          <PickerItem
            value="none"
            keywords={[t('empty.epic')]}
            selected={value === null}
            onSelect={() => {
              close();
              if (value !== null) onChange(null);
            }}
          >
            {t('empty.epic')}
          </PickerItem>
          {epics.map((epic) => (
            <PickerItem
              key={epic.id}
              value={epic.id}
              keywords={[epic.key, epic.title]}
              selected={epic.id === value?.id}
              onSelect={() => {
                close();
                if (epic.id !== value?.id)
                  onChange({ id: epic.id, key: epic.key, title: epic.title });
              }}
            >
              <IssueTypeIcon type="epic" />
              <span className="min-w-0 truncate">{`${epic.key} ${epic.title}`}</span>
            </PickerItem>
          ))}
        </>
      )}
    >
      {children}
    </Picker>
  );
}
