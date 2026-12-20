import {
  ISSUE_PRIORITIES,
  ISSUE_TYPES,
  type BacklogIssue,
  type IssueUser,
  type Label,
} from '@takt/contracts';
import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IssueTypeIcon } from '@/entities/issue';
import { LabelChip } from '@/entities/label';
import { UserAvatar } from '@/entities/user';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandItem, CommandList } from '@/shared/ui/command';
import { Input } from '@/shared/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Toggle } from '@/shared/ui/toggle';
import { isBacklogFilterActive, NONE, emptyBacklogFilter, type BacklogFilter } from '../model';

/** The values the filters offer. */
export interface BacklogFilterBarOptions {
  /** The epics of the backlog, in the order of the backlog. */
  epics: Pick<BacklogIssue, 'id' | 'key' | 'title'>[];
  /** The members who may be assigned: Lead and Member. */
  assignees: IssueUser[];
  labels: Label[];
}

interface BacklogFilterBarProps {
  filter: BacklogFilter;
  onChange: (next: BacklogFilter) => void;
  options: BacklogFilterBarOptions;
}

interface FilterChoice {
  value: string;
  /** The text the option is named by. */
  text: string;
  content: ReactNode;
}

interface MultiFilterProps {
  name: string;
  chosen: string[];
  choices: FilterChoice[];
  onChange: (chosen: string[]) => void;
}

/** A button that opens a list of values with checks. The list stays open while values are chosen. */
function MultiFilter({ name, chosen, choices, onChange }: MultiFilterProps) {
  const { t } = useTranslation('backlog');
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-full"
          data-active={chosen.length > 0 || undefined}
        >
          {chosen.length > 0 ? t('filters.count', { name, count: chosen.length }) : name}
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 max-w-[calc(100vw-2rem)] gap-0 p-0">
        <Command label={name}>
          <CommandList>
            <CommandEmpty>{t('filters.empty')}</CommandEmpty>
            {choices.map((choice) => {
              const selected = chosen.includes(choice.value);
              return (
                <CommandItem
                  key={choice.value}
                  value={choice.value}
                  keywords={[choice.text]}
                  data-checked={selected}
                  onSelect={() =>
                    onChange(
                      selected
                        ? chosen.filter((value) => value !== choice.value)
                        : [...chosen, choice.value],
                    )
                  }
                >
                  {choice.content}
                  {selected && <span className="sr-only">{t('filters.selected')}</span>}
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const truncated = (text: string) => <span className="min-w-0 truncate">{text}</span>;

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
      <MultiFilter
        name={t('backlog:filters.type')}
        chosen={filter.types}
        onChange={(types) => set({ types: types as BacklogFilter['types'] })}
        choices={ISSUE_TYPES.map((type) => ({
          value: type,
          text: t(`backlog:types.${type}`),
          content: (
            <>
              <IssueTypeIcon type={type} />
              {truncated(t(`backlog:types.${type}`))}
            </>
          ),
        }))}
      />
      <MultiFilter
        name={t('backlog:filters.epic')}
        chosen={filter.epicIds}
        onChange={(epicIds) => set({ epicIds })}
        choices={[
          none(t('issue:empty.epic')),
          ...options.epics.map((epic) => ({
            value: epic.id,
            text: `${epic.key} ${epic.title}`,
            content: truncated(`${epic.key} ${epic.title}`),
          })),
        ]}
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
      <MultiFilter
        name={t('backlog:filters.label')}
        chosen={filter.labelIds}
        onChange={(labelIds) => set({ labelIds })}
        choices={options.labels.map((label) => ({
          value: label.id,
          text: label.name,
          content: <LabelChip label={label} />,
        }))}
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
