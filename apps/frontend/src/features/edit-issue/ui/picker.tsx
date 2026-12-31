import { ChevronDown } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useHotkey, useHotkeysSetting } from '@/shared/lib/hotkeys';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

/**
 * Matches the typed text against the keywords of an item, ignoring case. The value of an item is
 * an id, so it is never matched.
 */
function keywordFilter(_value: string, search: string, keywords: string[] = []) {
  return keywords.join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0;
}

interface PickerProps {
  /** The name of the property, like «Статус». It names the trigger and the search field. */
  field: string;
  /** The current value as text, for the name of the trigger. */
  valueText: string;
  /** What the trigger shows. */
  children: ReactNode;
  /** The label of the search field. The list has no search when it is missing. */
  searchLabel?: string;
  /** The text of the search field, when the picker needs to read or clear it. */
  query?: string;
  /** Called while the user types in the search field. */
  onQueryChange?: (query: string) => void;
  /** The mark after the value in the trigger. A chevron by default. */
  indicator?: ReactNode;
  /** The items of the list. The function receives a function that closes the list. */
  items: (close: () => void) => ReactNode;
  /** Shown when no item matches the search. */
  emptyText?: string;
  /** The letter that opens the list from anywhere on the page, like `s`. */
  hotkey?: string;
}

/**
 * A property value that opens a list in a popover: a trigger button and a `Command` list. Radix
 * closes the list on `Esc` before the card, because the list is the top layer.
 */
export function Picker({
  field,
  valueText,
  children,
  searchLabel,
  query,
  onQueryChange,
  indicator = <ChevronDown aria-hidden className="text-muted-foreground" />,
  items,
  emptyText,
  hotkey,
}: PickerProps) {
  const { t } = useTranslation('issue');
  const [open, setOpen] = useState(false);
  const { enabled } = useHotkeysSetting();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useHotkey(
    hotkey ?? '',
    () => {
      // The list opens next to the trigger, so the trigger comes into view first.
      triggerRef.current?.scrollIntoView({ block: 'nearest' });
      setOpen(true);
    },
    { enabled: Boolean(hotkey) },
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onQueryChange?.('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          aria-keyshortcuts={enabled ? hotkey?.toUpperCase() : undefined}
          variant="ghost"
          size="sm"
          role="combobox"
          aria-label={t('picker.trigger', { field, value: valueText })}
          className="-ml-2 h-7 max-w-full min-w-0 gap-1.5 px-2 font-normal"
        >
          {children}
          {indicator}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 gap-0 p-0"
        // Without a search field nothing is tabbable, and the arrows would not reach the list.
        onOpenAutoFocus={(event) => {
          if (searchLabel) return;
          event.preventDefault();
          listRef.current?.focus();
        }}
      >
        <Command ref={listRef} filter={keywordFilter} label={searchLabel}>
          {searchLabel && <CommandInput value={query} onValueChange={onQueryChange} />}
          <CommandList>
            {emptyText && <CommandEmpty>{emptyText}</CommandEmpty>}
            {items(() => setOpen(false))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface PickerItemProps {
  /** A unique id of the item. */
  value: string;
  /** The text the search matches. */
  keywords: string[];
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
  /** Keeps the item in the list whatever the search says. */
  forceMount?: boolean;
}

/** An item of a picker list. A chosen item shows a check and tells it to screen readers. */
export function PickerItem({
  value,
  keywords,
  selected,
  onSelect,
  children,
  forceMount,
}: PickerItemProps) {
  const { t } = useTranslation('issue');
  return (
    <CommandItem
      value={value}
      keywords={keywords}
      forceMount={forceMount}
      data-checked={selected}
      onSelect={onSelect}
    >
      {children}
      {selected && <span className="sr-only">{t('picker.selected')}</span>}
    </CommandItem>
  );
}
