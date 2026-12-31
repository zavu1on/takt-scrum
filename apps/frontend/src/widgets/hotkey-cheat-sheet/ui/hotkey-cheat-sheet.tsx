import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { formatHotkey, useHotkey, useHotkeysSetting } from '@/shared/lib/hotkeys';
import { Checkbox } from '@/shared/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Kbd } from '@/shared/ui/kbd';
import { Label } from '@/shared/ui/label';

// The keys of a row are pressed together, `next` follows them. `combo` is labelled by the platform.
const GROUPS = [
  {
    name: 'groups.organization',
    shortcuts: [
      { action: 'actions.palette', combo: 'mod+k' },
      { action: 'actions.newIssue', keys: ['N'] },
      { action: 'actions.search', keys: ['/'] },
      { action: 'actions.organizations', keys: ['O'] },
      { action: 'actions.toBacklog', keys: ['G'], next: 'B' },
      { action: 'actions.toBoard', keys: ['G'], next: 'D' },
      { action: 'actions.toSprint', keys: ['G'], next: 'S' },
      { action: 'actions.toReports', keys: ['G'], next: 'R' },
      { action: 'actions.sheet', keys: ['?'] },
    ],
  },
  {
    name: 'groups.card',
    shortcuts: [
      { action: 'actions.copyKey', keys: ['C'] },
      { action: 'actions.assignee', keys: ['A'] },
      { action: 'actions.status', keys: ['S'] },
      { action: 'actions.priority', keys: ['P'] },
      { action: 'actions.estimate', keys: ['E'] },
      { action: 'actions.labels', keys: ['L'] },
    ],
  },
  {
    name: 'groups.backlog',
    shortcuts: [
      { action: 'actions.moveUp', keys: ['Alt', '↑'] },
      { action: 'actions.moveDown', keys: ['Alt', '↓'] },
    ],
  },
  {
    name: 'groups.board',
    shortcuts: [
      { action: 'actions.moveRight', keys: ['Shift', '→'] },
      { action: 'actions.moveLeft', keys: ['Shift', '←'] },
    ],
  },
] as const;

function ShortcutGroup({ group }: { group: (typeof GROUPS)[number] }) {
  const { t } = useTranslation('hotkeys');
  const headingId = useId();
  return (
    <section className="flex flex-col gap-1">
      <h3 id={headingId} className="font-medium">
        {t(group.name)}
      </h3>
      <ul aria-labelledby={headingId} className="flex flex-col divide-y">
        {group.shortcuts.map((shortcut) => (
          <li key={shortcut.action} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0">{t(shortcut.action)}</span>
            <span className="flex shrink-0 items-center gap-1">
              {('combo' in shortcut ? formatHotkey(shortcut.combo).split(' ') : shortcut.keys).map(
                (key) => (
                  <Kbd key={key}>{key}</Kbd>
                ),
              )}
              {'next' in shortcut && (
                <>
                  <span className="text-xs text-muted-foreground">{t('then')}</span>
                  <Kbd>{shortcut.next}</Kbd>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface HotkeyCheatSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The dialog «Горячие клавиши». The key `?` opens it on the pages of an organization. */
export function HotkeyCheatSheet({ open, onOpenChange }: HotkeyCheatSheetProps) {
  const { t } = useTranslation('hotkeys');
  const { organization } = useCurrentOrganization();
  const { enabled, setEnabled } = useHotkeysSetting();
  const checkboxId = useId();
  const noteId = useId();
  // The wizard of a new organization has a slug too, but it has no hotkeys.
  const onOrganizationPage = Boolean(useMatch('/o/:orgSlug/*'));
  useHotkey('?', () => onOpenChange(true), {
    enabled: onOrganizationPage && Boolean(organization),
  });

  // The dialog has no trigger, so Radix gives the focus back to nothing on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        // The focus is still where it was before the dialog.
        onOpenAutoFocus={() => {
          returnFocusRef.current = document.activeElement as HTMLElement | null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <div className="flex items-start gap-2">
          <Checkbox
            id={checkboxId}
            aria-describedby={noteId}
            checked={enabled}
            onCheckedChange={(checked) => setEnabled(checked === true)}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor={checkboxId}>{t('enabled')}</Label>
            <p id={noteId} className="text-xs text-muted-foreground">
              {t('paletteAlwaysWorks', { keys: formatHotkey('mod+k') })}
            </p>
          </div>
        </div>
        {GROUPS.map((group) => (
          <ShortcutGroup key={group.name} group={group} />
        ))}
      </DialogContent>
    </Dialog>
  );
}
