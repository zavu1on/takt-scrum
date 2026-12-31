import { useQuery } from '@tanstack/react-query';
import type { IssueSearchResult } from '@takt/contracts';
import { useState, type KeyboardEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { IssueTypeIcon, issueSearchQuery } from '@/entities/issue';
import { useCurrentOrganization } from '@/entities/organization';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { Command, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverAnchor, PopoverContent } from '@/shared/ui/popover';

const DEBOUNCE_MS = 250;

interface IssueSearchProps {
  /** Moves the focus into the field when it appears. */
  autoFocus?: boolean;
  /** Called when the field loses the focus or `Esc` is pressed on an empty field. */
  onDismiss?: () => void;
  /** The input of the field, for the callers that move the focus into it. */
  ref?: Ref<HTMLInputElement>;
}

function Status({ children, role }: { children: string; role?: 'alert' | 'status' }) {
  return (
    <div role={role} className="px-2 py-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function ResultRow({ result }: { result: IssueSearchResult }) {
  return (
    <>
      <IssueTypeIcon type={result.type} />
      <span className="shrink-0 font-medium">{result.key}</span>{' '}
      <span className="min-w-0 flex-1 truncate">
        {result.title}
        {' · '}
        <span className="text-muted-foreground">{result.project.name}</span>
      </span>
    </>
  );
}

/**
 * Search field of the header: lists the issues of the current organization while the user types and opens the chosen one.
 * Renders nothing outside `/o/:orgSlug/*`.
 */
export function IssueSearch({ autoFocus, onDismiss, ref }: IssueSearchProps) {
  const { t } = useTranslation('issue');
  const navigate = useNavigate();
  const { organization } = useCurrentOrganization();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const trimmed = text.trim();
  const debounced = useDebouncedValue(trimmed, DEBOUNCE_MS);
  const hasText = trimmed !== '';

  const { data, isError, isPlaceholderData } = useQuery({
    ...issueSearchQuery(organization?.id ?? '', debounced),
    enabled: Boolean(organization) && debounced !== '',
  });

  if (!organization) return null;

  const showList = open && hasText;
  // cmdk keeps the old selection when its item leaves the list, so the first result is chosen here.
  const activeValue = data?.some((result) => result.id === selected)
    ? selected
    : (data?.[0]?.id ?? '');

  function openIssue(result: IssueSearchResult) {
    void navigate(`/o/${organization?.slug}/p/${result.project.key}/issues/${result.key}`);
    setText('');
    setSelected('');
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !hasText) onDismiss?.();
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !showList) return;
    // Enter is handled here, not by cmdk: cmdk reads the selected row from the DOM, which has no
    // selected row for a moment after the list changes. Only the answer to the current text counts.
    event.preventDefault();
    const current =
      trimmed === debounced && !isPlaceholderData
        ? data?.find((result) => result.id === activeValue)
        : undefined;
    if (current) openIssue(current);
  }

  return (
    <Command
      label={t('issueSearch.label')}
      shouldFilter={false}
      value={activeValue}
      onValueChange={setSelected}
      className="w-full overflow-visible bg-transparent p-0"
      onKeyDown={handleKeyDown}
    >
      <Popover open={showList} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div>
            <CommandInput
              ref={ref}
              // Tells the card of an issue that an `Esc` here only leaves the field.
              data-header-search
              placeholder={t('issueSearch.placeholder')}
              value={text}
              onValueChange={(value) => {
                setText(value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={onDismiss}
              autoFocus={autoFocus}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          // Above the header, which rises over the card of an issue while the field has the focus.
          className="z-52 w-(--radix-popover-trigger-width) min-w-72 p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest('[cmdk-root]'))
              event.preventDefault();
          }}
          // Keeps the focus in the field when a result is clicked.
          onMouseDown={(event) => event.preventDefault()}
        >
          <CommandList>
            {isError ? (
              <Status role="alert">{t('issueSearch.error')}</Status>
            ) : !data ? (
              <Status role="status">{t('issueSearch.loading')}</Status>
            ) : data.length === 0 ? (
              <Status>{t('issueSearch.empty')}</Status>
            ) : (
              data.map((result) => (
                <CommandItem key={result.id} value={result.id} onSelect={() => openIssue(result)}>
                  <ResultRow result={result} />
                </CommandItem>
              ))
            )}
          </CommandList>
        </PopoverContent>
      </Popover>
    </Command>
  );
}
