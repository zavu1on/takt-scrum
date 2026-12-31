import { ISSUE_PRIORITIES, ISSUE_STATUSES, ISSUE_TYPES, STORY_POINTS_SCALE } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { IssueStatusIcon, IssueTypeIcon, type IssueCard } from '@/entities/issue';
import { Picker, PickerItem } from './picker';
import type { ReactNode } from 'react';

interface ValuePickerProps<V> {
  value: V;
  onChange: (value: V) => void;
  /** What the trigger shows. */
  children: ReactNode;
  /** The letter that opens the list. */
  hotkey?: string;
}

export function StatusPicker({
  value,
  onChange,
  children,
  hotkey,
}: ValuePickerProps<IssueCard['status']>) {
  const { t } = useTranslation('issue');
  return (
    <Picker
      field={t('fields.status')}
      hotkey={hotkey}
      valueText={t(`status.${value}`)}
      items={(close) =>
        ISSUE_STATUSES.map((status) => (
          <PickerItem
            key={status}
            value={status}
            keywords={[t(`status.${status}`)]}
            selected={status === value}
            onSelect={() => {
              close();
              if (status !== value) onChange(status);
            }}
          >
            <IssueStatusIcon status={status} />
            {t(`status.${status}`)}
          </PickerItem>
        ))
      }
    >
      {children}
    </Picker>
  );
}

export function PriorityPicker({
  value,
  onChange,
  children,
  hotkey,
}: ValuePickerProps<IssueCard['priority']>) {
  const { t } = useTranslation('issue');
  return (
    <Picker
      field={t('fields.priority')}
      hotkey={hotkey}
      valueText={t(`priority.${value}`)}
      items={(close) =>
        ISSUE_PRIORITIES.map((priority) => (
          <PickerItem
            key={priority}
            value={priority}
            keywords={[t(`priority.${priority}`)]}
            selected={priority === value}
            onSelect={() => {
              close();
              if (priority !== value) onChange(priority);
            }}
          >
            {t(`priority.${priority}`)}
          </PickerItem>
        ))
      }
    >
      {children}
    </Picker>
  );
}

export function TypePicker({ value, onChange, children }: ValuePickerProps<IssueCard['type']>) {
  const { t } = useTranslation('issue');
  const { t: tBacklog } = useTranslation('backlog');
  return (
    <Picker
      field={t('fields.type')}
      valueText={tBacklog(`types.${value}`)}
      items={(close) =>
        ISSUE_TYPES.map((type) => (
          <PickerItem
            key={type}
            value={type}
            keywords={[tBacklog(`types.${type}`)]}
            selected={type === value}
            onSelect={() => {
              close();
              if (type !== value) onChange(type);
            }}
          >
            <IssueTypeIcon type={type} />
            {tBacklog(`types.${type}`)}
          </PickerItem>
        ))
      }
    >
      {children}
    </Picker>
  );
}

export function EstimatePicker({
  value,
  onChange,
  children,
  hotkey,
}: ValuePickerProps<IssueCard['storyPoints']>) {
  const { t } = useTranslation('issue');
  const options = [null, ...STORY_POINTS_SCALE] as const;
  const text = (points: IssueCard['storyPoints']) =>
    points === null ? t('empty.estimate') : String(points);
  return (
    <Picker
      field={t('fields.estimate')}
      hotkey={hotkey}
      valueText={text(value)}
      items={(close) =>
        options.map((points) => (
          <PickerItem
            key={points ?? 'none'}
            value={String(points)}
            keywords={[text(points)]}
            selected={points === value}
            onSelect={() => {
              close();
              if (points !== value) onChange(points);
            }}
          >
            {text(points)}
          </PickerItem>
        ))
      }
    >
      {children}
    </Picker>
  );
}
