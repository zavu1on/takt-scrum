import type { IssueSearchResult } from '@takt/contracts';
import { useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { Command, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverAnchor, PopoverContent } from '@/shared/ui/popover';
import { useIssueSearch } from '../model/use-issue-search';
import { IssueResultRow } from './issue-result-row';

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
  const hasText = text.trim() !== '';
  const rootRef = useRef<HTMLDivElement>(null);
  const { data, isError, isCurrent } = useIssueSearch(text);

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
    const current = isCurrent ? data?.find((result) => result.id === activeValue) : undefined;
    if (current) openIssue(current);
  }

  return (
    <Command
      ref={rootRef}
      // Without it cmdk takes `Ctrl+K`, which opens the command palette, as «previous row».
      vimBindings={false}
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
              asChild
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
            >
              {/* cmdk always reports an open list. Only attributes of the child can override it. */}
              <input
                {...(showList
                  ? {}
                  : {
                      'aria-expanded': false,
                      'aria-controls': undefined,
                      'aria-activedescendant': undefined,
                    })}
              />
            </CommandInput>
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          // Above the header, which rises over the card of an issue while the field has the focus.
          className="z-52 w-(--radix-popover-trigger-width) min-w-72 p-1"
          // The list does not keep `Ctrl/Cmd+K` silent, although it is a dialog for Radix.
          data-hotkeys-passthrough
          onOpenAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            // Only its own field keeps the list open, the command palette has a field too.
            const root = event.target instanceof Element && event.target.closest('[cmdk-root]');
            if (root && root === rootRef.current) event.preventDefault();
          }}
          // Keeps the focus in the field when a result is clicked.
          onMouseDown={(event) => event.preventDefault()}
        >
          <CommandList data-hotkeys-passthrough>
            {isError ? (
              <Status role="alert">{t('issueSearch.error')}</Status>
            ) : !data ? (
              <Status role="status">{t('issueSearch.loading')}</Status>
            ) : data.length === 0 ? (
              <Status>{t('issueSearch.empty')}</Status>
            ) : (
              data.map((result) => (
                <CommandItem key={result.id} value={result.id} onSelect={() => openIssue(result)}>
                  <IssueResultRow result={result} />
                </CommandItem>
              ))
            )}
          </CommandList>
        </PopoverContent>
      </Popover>
    </Command>
  );
}
