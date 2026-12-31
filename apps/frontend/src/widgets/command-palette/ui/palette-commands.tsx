import type { IssueSearchResult } from '@takt/contracts';
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { IssueResultRow, useIssueSearch } from '@/features/search-issues';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Skeleton } from '@/shared/ui/skeleton';
import { COMMAND_GROUPS, filterCommands, type PaletteAction } from '../model/commands';
import { usePaletteCommands } from '../model/use-palette-commands';

interface PaletteCommandsProps {
  organization: { id: string; slug: string };
  projectKey?: string;
  onNewIssue?: () => void;
  /** Closes the palette and runs the chosen command. */
  onChoose: (action: PaletteAction) => void;
}

/** The field, the commands and the found issues. It mounts with the dialog, so the field starts empty. */
export function PaletteCommands({
  organization,
  projectKey,
  onNewIssue,
  onChoose,
}: PaletteCommandsProps) {
  const { t } = useTranslation('palette');
  const { t: tIssue } = useTranslation('issue');
  const { commands, projectsPending, projectsFailed } = usePaletteCommands(
    organization,
    projectKey,
    onNewIssue,
  );
  const [text, setText] = useState('');
  const [selected, setSelected] = useState('');
  const navigate = useNavigate();
  const found = filterCommands(commands, text);
  const hasText = text.trim() !== '';
  const search = useIssueSearch(text);
  // An old answer stays in the list until the new one comes, like in the field of the header.
  const issues = hasText ? (search.data ?? []) : [];
  const ids = [...found, ...issues].map((row) => row.id);
  // cmdk keeps the old selection when its item leaves the list, so the first row is chosen here.
  // The issues are the last group, so an answer of the server only adds rows below.
  const activeValue = ids.includes(selected) ? selected : (ids[0] ?? '');

  // Not before the answer to the current text, so the message does not flash while the user types.
  const nothingFound =
    hasText && search.isCurrent && search.data?.length === 0 && !projectsPending && !found.length;

  function openIssue(issue: IssueSearchResult) {
    // Only an issue of the answer to the current text opens.
    if (!search.isCurrent) return;
    onChoose({
      run: () =>
        void navigate(`/o/${organization.slug}/p/${issue.project.key}/issues/${issue.key}`),
    });
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    // Enter is handled here, not by cmdk: cmdk reads the selected row from the DOM, which has no
    // selected row for a moment after the list changes.
    event.preventDefault();
    const command = found.find((row) => row.id === activeValue);
    const issue = issues.find((row) => row.id === activeValue);
    if (command) onChoose(command);
    else if (issue) openIssue(issue);
  }

  return (
    <Command
      label={t('title')}
      shouldFilter={false}
      // Without it cmdk takes `Ctrl+K` as «previous row».
      vimBindings={false}
      value={activeValue}
      onValueChange={setSelected}
      onKeyDown={handleKeyDown}
      className="h-auto p-0"
    >
      <CommandInput
        placeholder={t('placeholder')}
        value={text}
        onValueChange={(value) => {
          setText(value);
          // The first row of the new list is chosen, also when the old choice is still in it.
          setSelected('');
        }}
      />
      <CommandList className="mt-1 max-h-[min(24rem,calc(100dvh-8rem))]">
        {COMMAND_GROUPS.map((group) => {
          if (group === 'projects' && projectsPending) {
            return (
              <div key={group} aria-busy="true" className="flex flex-col gap-1 p-1">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            );
          }
          const rows = found.filter((command) => command.group === group);
          if (rows.length === 0) return null;
          return (
            <CommandGroup key={group} heading={t(`groups.${group}`)}>
              {rows.map((command) => (
                <CommandItem
                  key={command.id}
                  value={command.id}
                  // `data-checked` draws the mark, `aria-checked` tells it to a screen reader.
                  data-checked={command.checked}
                  aria-checked={command.checked}
                  onSelect={() => onChoose(command)}
                >
                  {command.icon}
                  <span className="min-w-0 truncate">{command.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
        {issues.length > 0 && (
          <CommandGroup heading={t('groups.issues')}>
            {issues.map((issue) => (
              <CommandItem key={issue.id} value={issue.id} onSelect={() => openIssue(issue)}>
                <IssueResultRow result={issue} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {hasText && !search.data && !search.isError && (
          <div aria-busy="true" className="flex flex-col gap-1 p-1">
            <Skeleton className="h-8 w-full" />
          </div>
        )}
      </CommandList>
      {nothingFound && (
        <p role="status" className="px-2 py-6 text-center text-sm text-muted-foreground">
          {tIssue('issueSearch.empty')}
        </p>
      )}
      {hasText && search.isError && (
        <p role="alert" className="px-2 py-3 text-center text-sm text-muted-foreground">
          {tIssue('issueSearch.error')}
        </p>
      )}
      {projectsFailed && (
        <p role="alert" className="px-2 py-3 text-center text-sm text-muted-foreground">
          {t('projectsError')}
        </p>
      )}
    </Command>
  );
}
