import { ISSUE_TYPES, type BacklogIssue, type IssueUser, type Label } from '@takt/contracts';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IssueTypeIcon } from '@/entities/issue';
import { LabelChip } from '@/entities/label';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { NONE, type IssueFilter } from '../model';

/** The values the filters offer. */
export interface IssueFilterBarOptions {
  /** The epics of the backlog, in the order of the backlog. */
  epics: Pick<BacklogIssue, 'id' | 'key' | 'title'>[];
  /** The members who may be assigned: Lead and Member. */
  assignees: IssueUser[];
  labels: Label[];
}

export interface FilterChoice {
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
export function MultiFilter({ name, chosen, choices, onChange }: MultiFilterProps) {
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

export const truncated = (text: string) => <span className="min-w-0 truncate">{text}</span>;

interface FieldFilterProps<T> {
  chosen: T;
  onChange: (chosen: T) => void;
}

export function TypeFilter({ chosen, onChange }: FieldFilterProps<IssueFilter['types']>) {
  const { t } = useTranslation('backlog');
  return (
    <MultiFilter
      name={t('filters.type')}
      chosen={chosen}
      onChange={(types) => onChange(types as IssueFilter['types'])}
      choices={ISSUE_TYPES.map((type) => ({
        value: type,
        text: t(`types.${type}`),
        content: (
          <>
            <IssueTypeIcon type={type} />
            {truncated(t(`types.${type}`))}
          </>
        ),
      }))}
    />
  );
}

export function EpicFilter({
  chosen,
  onChange,
  epics,
}: FieldFilterProps<string[]> & { epics: IssueFilterBarOptions['epics'] }) {
  const { t } = useTranslation(['backlog', 'issue']);
  const noEpic = t('issue:empty.epic');
  return (
    <MultiFilter
      name={t('backlog:filters.epic')}
      chosen={chosen}
      onChange={onChange}
      choices={[
        { value: NONE, text: noEpic, content: truncated(noEpic) },
        ...epics.map((epic) => ({
          value: epic.id,
          text: `${epic.key} ${epic.title}`,
          content: truncated(`${epic.key} ${epic.title}`),
        })),
      ]}
    />
  );
}

export function LabelFilter({
  chosen,
  onChange,
  labels,
}: FieldFilterProps<string[]> & { labels: Label[] }) {
  const { t } = useTranslation('backlog');
  return (
    <MultiFilter
      name={t('filters.label')}
      chosen={chosen}
      onChange={onChange}
      choices={labels.map((label) => ({
        value: label.id,
        text: label.name,
        content: <LabelChip label={label} />,
      }))}
    />
  );
}
