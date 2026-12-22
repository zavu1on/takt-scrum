import { ISSUE_PRIORITIES } from '@takt/contracts';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/entities/user';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Toggle } from '@/shared/ui/toggle';
import { isBacklogFilterActive, NONE, emptyBacklogFilter, type BacklogFilter } from '../model';
import {
  EpicFilter,
  LabelFilter,
  MultiFilter,
  truncated,
  TypeFilter,
  type IssueFilterBarOptions,
} from './multi-filter';

/** The values the filters offer. */
export type BacklogFilterBarOptions = IssueFilterBarOptions;

interface BacklogFilterBarProps {
  filter: BacklogFilter;
  onChange: (next: BacklogFilter) => void;
  options: BacklogFilterBarOptions;
}

/**
 * The bar above the backlog: a search field, the filters by type, epic, assignee, label and
 * priority, the «Готово к спринту» toggle and the button that resets everything.
 */
export function BacklogFilterBar({ filter, onChange, options }: BacklogFilterBarProps) {
  const { t } = useTranslation(['backlog', 'issue']);
  // The address changes after the typed text, so the field keeps its own text while it has the focus.
  const searchRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(filter.query);
  useEffect(() => {
    if (document.activeElement !== searchRef.current) setDraft(filter.query);
  }, [filter.query]);
  const set = (patch: Partial<BacklogFilter>) => onChange({ ...filter, ...patch });
  const none = (text: string) => ({ value: NONE, text, content: truncated(text) });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t('backlog:filters.search')}
          placeholder={t('backlog:filters.search')}
          className="h-7 pl-8"
          ref={searchRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            set({ query: event.target.value });
          }}
        />
      </div>
      <TypeFilter chosen={filter.types} onChange={(types) => set({ types })} />
      <EpicFilter
        chosen={filter.epicIds}
        onChange={(epicIds) => set({ epicIds })}
        epics={options.epics}
      />
      <MultiFilter
        name={t('backlog:filters.assignee')}
        chosen={filter.assigneeIds}
        onChange={(assigneeIds) => set({ assigneeIds })}
        choices={[
          none(t('backlog:filters.noAssignee')),
          ...options.assignees.map((member) => ({
            value: member.userId,
            text: member.name,
            content: (
              <>
                <UserAvatar
                  decorative
                  className="size-5"
                  user={{ id: member.userId, name: member.name, avatarUrl: member.avatarUrl }}
                />
                {truncated(member.name)}
              </>
            ),
          })),
        ]}
      />
      <LabelFilter
        chosen={filter.labelIds}
        onChange={(labelIds) => set({ labelIds })}
        labels={options.labels}
      />
      <MultiFilter
        name={t('backlog:filters.priority')}
        chosen={filter.priorities}
        onChange={(priorities) => set({ priorities: priorities as BacklogFilter['priorities'] })}
        choices={ISSUE_PRIORITIES.map((priority) => ({
          value: priority,
          text: t(`issue:priority.${priority}`),
          content: truncated(t(`issue:priority.${priority}`)),
        }))}
      />
      <Toggle
        variant="outline"
        size="sm"
        pressed={filter.ready}
        onPressedChange={(ready) => set({ ready })}
      >
        {t('backlog:filters.ready')}
      </Toggle>
      {isBacklogFilterActive(filter) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setDraft('');
            onChange(emptyBacklogFilter());
          }}
        >
          {t('backlog:filters.reset')}
        </Button>
      )}
    </div>
  );
}
