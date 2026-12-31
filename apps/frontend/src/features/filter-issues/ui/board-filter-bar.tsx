import { UserRoundX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/entities/user';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Toggle } from '@/shared/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import {
  emptyIssueFilter,
  isIssueFilterActive,
  isOnlyMine,
  NONE,
  toggleOnlyMine,
  type IssueFilter,
} from '../model';
import { EpicFilter, LabelFilter, TypeFilter, type IssueFilterBarOptions } from './multi-filter';

interface BoardFilterBarProps {
  filter: IssueFilter;
  onChange: (next: IssueFilter) => void;
  options: IssueFilterBarOptions;
  /** The signed-in user. «Только мои» is shown when an issue can be assigned to them. */
  currentUserId: string | undefined;
}

// The ring marks the chosen avatar, so the state does not depend on the background colour only.
// Its box-shadow hides the focus ring of the toggle, so the focus has its own outline around it.
// `outline-solid` is needed, because the base `outline-none` turns the outline style off.
const AVATAR_ITEM = cn(
  'size-8 rounded-full p-0 data-[state=on]:ring-2 data-[state=on]:ring-primary data-[state=on]:ring-offset-2 data-[state=on]:ring-offset-background',
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground focus-visible:outline-solid',
);

/**
 * The bar above the columns of the board: «Только мои», the assignees as avatars, the filters by
 * type, epic and label and the button that resets everything.
 */
export function BoardFilterBar({ filter, onChange, options, currentUserId }: BoardFilterBarProps) {
  const { t } = useTranslation(['board', 'backlog']);
  const set = (patch: Partial<IssueFilter>) => onChange({ ...filter, ...patch });
  const noAssignee = t('backlog:filters.noAssignee');
  const assignable = options.assignees.some(({ userId }) => userId === currentUserId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {currentUserId && assignable && (
        <Toggle
          variant="outline"
          size="sm"
          pressed={isOnlyMine(filter, currentUserId)}
          onPressedChange={() => onChange(toggleOnlyMine(filter, currentUserId))}
        >
          {t('board:filters.onlyMine')}
        </Toggle>
      )}
      <ToggleGroup
        type="multiple"
        aria-label={t('backlog:filters.assignee')}
        className="max-w-full flex-wrap py-0.5"
        value={filter.assigneeIds}
        onValueChange={(assigneeIds) => set({ assigneeIds })}
      >
        <ToggleGroupItem
          value={NONE}
          aria-label={noAssignee}
          title={noAssignee}
          className={AVATAR_ITEM}
        >
          <UserRoundX aria-hidden className="text-muted-foreground" />
        </ToggleGroupItem>
        {options.assignees.map((member) => (
          <ToggleGroupItem
            key={member.userId}
            value={member.userId}
            title={member.name}
            className={AVATAR_ITEM}
          >
            <span className="sr-only">{member.name}</span>
            <UserAvatar
              decorative
              className="size-8"
              user={{ id: member.userId, name: member.name, avatarUrl: member.avatarUrl }}
            />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <TypeFilter chosen={filter.types} onChange={(types) => set({ types })} />
      <EpicFilter
        chosen={filter.epicIds}
        onChange={(epicIds) => set({ epicIds })}
        epics={options.epics}
      />
      <LabelFilter
        chosen={filter.labelIds}
        onChange={(labelIds) => set({ labelIds })}
        labels={options.labels}
      />
      {isIssueFilterActive(filter) && (
        <Button variant="ghost" size="sm" onClick={() => onChange(emptyIssueFilter())}>
          {t('backlog:filters.reset')}
        </Button>
      )}
    </div>
  );
}
