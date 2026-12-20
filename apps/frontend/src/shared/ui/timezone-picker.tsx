import { ChevronsUpDown } from 'lucide-react';
import { useMemo, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import {
  listTimezones,
  searchTimezones,
  timezoneOffsetLabel,
  type TimezoneOption,
} from '@/shared/lib/timezones';
import { cn } from '@/shared/lib/utils';
import { Button } from './button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './command';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

interface TimezonePickerProps
  extends Omit<ComponentProps<typeof Button>, 'value' | 'onChange' | 'children'> {
  value: string;
  onChange: (timezone: string) => void;
}

/** A searchable list of time zones. Every item shows the zone name and its offset from UTC. */
export function TimezonePicker({ value, onChange, className, ...props }: TimezonePickerProps) {
  const { t, i18n } = useTranslation('profile');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const options = useMemo<TimezoneOption[]>(() => listTimezones(i18n.language), [i18n.language]);
  const visible = useMemo(() => searchTimezones(options, query), [options, query]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn('w-full justify-between font-normal', className)}
          {...props}
        >
          <span className="truncate">{value}</span>
          <span className="ml-auto shrink-0 text-muted-foreground">
            {timezoneOffsetLabel(value, i18n.language)}
          </span>
          <ChevronsUpDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) gap-0 p-0"
      >
        <Command shouldFilter={false} defaultValue={value}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={t('details.timezoneSearch')}
          />
          <CommandList className="max-h-80">
            <CommandEmpty>{t('details.timezoneEmpty')}</CommandEmpty>
            <CommandGroup>
              {visible.map((zone) => (
                <CommandItem
                  key={zone.id}
                  value={zone.id}
                  data-checked={zone.id === value}
                  // Brings the chosen zone into view when the list opens.
                  ref={(element: HTMLDivElement | null) => {
                    if (zone.id === value) element?.scrollIntoView({ block: 'center' });
                  }}
                  onSelect={() => {
                    onChange(zone.id);
                    setOpen(false);
                  }}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate">{zone.id}</span>
                    <span className="ml-auto shrink-0 text-muted-foreground">
                      {zone.offsetLabel}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
