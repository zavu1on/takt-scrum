import { CHECK_IN_LINKED_ISSUES_MAX } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { boardQuery } from '@/entities/issue';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Skeleton } from '@/shared/ui/skeleton';
import type { LinkedIssueValue } from '../model/check-in-form';

interface LinkedIssuesFieldProps {
  organizationId: string;
  projectKey: string;
  sprintId: string;
  value: LinkedIssueValue[];
  onChange: (value: LinkedIssueValue[]) => void;
}

function keywordFilter(_value: string, search: string, keywords: string[] = []) {
  return keywords.join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0;
}

/** «Заблокированные задачи»: the issues that the blockers text of a check-in blocks. */
export function LinkedIssuesField({
  organizationId,
  projectKey,
  sprintId,
  value,
  onChange,
}: LinkedIssuesFieldProps) {
  const { t } = useTranslation('checkIns');
  const [open, setOpen] = useState(false);
  // Read only for an open list, so a check-in without blockers makes no extra request.
  const board = useQuery({ ...boardQuery(organizationId, projectKey), enabled: open });
  const issues = (board.data?.sprint?.id === sprintId ? board.data.issues : []).filter(
    (issue) => issue.status !== 'done',
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const chosenIds = new Set(value.map((issue) => issue.id));
  const full = value.length >= CHECK_IN_LINKED_ISSUES_MAX;
  function remove(id: string) {
    onChange(value.filter((issue) => issue.id !== id));
    // The focused button is about to disappear.
    trigger.current?.focus();
  }
  const picker = (
    // Modal: without it the surrounding dialog blocks the scrolling of the list by the wheel.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          role="combobox"
          aria-label={t('issues.label')}
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          {t('issues.label')}
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) gap-0 p-0">
        <Command filter={keywordFilter} label={t('issues.search')}>
          <CommandInput />
          {full && (
            <p role="status" className="px-2 pt-2 text-xs text-muted-foreground">
              {t('issues.limit', { max: CHECK_IN_LINKED_ISSUES_MAX })}
            </p>
          )}
          {board.isError && !board.data && (
            <p role="alert" className="px-2 pt-2 text-sm text-destructive">
              {t('issues.failed')}
            </p>
          )}
          {board.isPending && (
            <div aria-busy="true" className="flex flex-col gap-1 p-1">
              <Skeleton className="h-8" />
              <Skeleton className="h-8" />
              <Skeleton className="h-8" />
            </div>
          )}
          <CommandList label={t('issues.label')}>
            {board.data && <CommandEmpty>{t('issues.empty')}</CommandEmpty>}
            {issues.map((issue) => {
              const chosen = chosenIds.has(issue.id);
              return (
                <CommandItem
                  key={issue.id}
                  value={issue.id}
                  keywords={[issue.key, issue.title]}
                  disabled={full && !chosen}
                  aria-checked={chosen}
                  data-checked={chosen}
                  onSelect={() =>
                    chosen
                      ? onChange(value.filter((other) => other.id !== issue.id))
                      : onChange([
                          ...value,
                          {
                            id: issue.id,
                            key: issue.key,
                            title: issue.title,
                            blocked: issue.blocker !== null,
                          },
                        ])
                  }
                >
                  <span className="min-w-0 wrap-anywhere">{`${issue.key} ${issue.title}`}</span>
                  {issue.blocker && (
                    <span className="shrink-0 text-xs text-destructive">{t('issues.blocked')}</span>
                  )}
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  return (
    <div className="flex flex-col gap-2">
      {picker}
      {value.length > 0 && (
        <ul className="flex flex-col gap-1">
          {value.map((issue) => (
            <li key={issue.id} className="flex items-start gap-2">
              <span className="min-w-0 flex-1 py-0.5 wrap-anywhere">{`${issue.key} ${issue.title}`}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('issues.remove', { key: issue.key })}
                onClick={() => remove(issue.id)}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
