import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Keyboard, Monitor, Moon, Search, Settings, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useMatch, useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { IssueSearch } from '@/features/search-issues';
import { SignOutMenuItem } from '@/features/sign-out';
import { useChangeAppearance } from '@/features/change-appearance';
import { useHotkey } from '@/shared/lib/hotkeys';
import { cn } from '@/shared/lib/utils';
import type { Theme } from '@/shared/lib/theme';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Logo } from '@/shared/ui/logo';
import { Skeleton } from '@/shared/ui/skeleton';

const THEMES = [
  { value: 'light', labelKey: 'theme.light', Icon: Sun },
  { value: 'dark', labelKey: 'theme.dark', Icon: Moon },
  { value: 'system', labelKey: 'theme.system', Icon: Monitor },
] as const satisfies readonly { value: Theme; labelKey: string; Icon: unknown }[];

function isTheme(value: string): value is Theme {
  return THEMES.some((theme) => theme.value === value);
}

function UserMenu({ onOpenHotkeys }: { onOpenHotkeys?: () => void }) {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const { mutate: changeAppearance } = useChangeAppearance();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hotkeysChosenRef = useRef(false);

  if (!user) return <Skeleton className="size-8 rounded-full" />;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={triggerRef} variant="ghost" className="gap-1 rounded-full px-1">
          <UserAvatar user={user} />
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-60"
        // The dialog opens after the menu is gone, with the focus on the button to come back to.
        onCloseAutoFocus={(event) => {
          if (!hotkeysChosenRef.current) return;
          hotkeysChosenRef.current = false;
          event.preventDefault();
          triggerRef.current?.focus();
          onOpenHotkeys?.();
        }}
      >
        <DropdownMenuLabel className="flex items-center gap-2 py-2 font-normal">
          <UserAvatar user={user} decorative />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
            <span className="truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to="/me/profile">
              <Settings />
              {t('userMenu.settings')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (hotkeysChosenRef.current = true)}>
            <Keyboard />
            {t('userMenu.hotkeys')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('userMenu.theme')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={user.theme}
          onValueChange={(value) => isTheme(value) && changeAppearance({ theme: value })}
        >
          {THEMES.map(({ value, labelKey, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value} onSelect={(e) => e.preventDefault()}>
              <Icon />
              {t(labelKey)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <SignOutMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The issue search of the header. Below 768 px it is a button that expands the field over the whole header. */
function HeaderSearch({
  wide,
  expanded,
  onExpandedChange,
}: {
  wide: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const { t } = useTranslation('issue');
  const { organization } = useCurrentOrganization();
  const inputRef = useRef<HTMLInputElement>(null);
  // The wizard of a new organization has a slug too, but it has no hotkeys.
  const onOrganizationPage = Boolean(useMatch('/o/:orgSlug/*'));
  useHotkey(
    '/',
    () => {
      // Only the collapsed narrow search has no input yet, and a new one takes the focus itself.
      if (inputRef.current) inputRef.current.focus();
      else onExpandedChange(true);
    },
    { enabled: onOrganizationPage && Boolean(organization) },
  );
  if (!organization) return null;

  if (wide) {
    return (
      <div className="mx-4 hidden max-w-md min-w-0 flex-1 md:block">
        <IssueSearch ref={inputRef} />
      </div>
    );
  }

  if (expanded) {
    return (
      <div className="min-w-0 flex-1">
        <IssueSearch ref={inputRef} autoFocus onDismiss={() => onExpandedChange(false)} />
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="ml-auto"
      aria-label={t('issueSearch.label')}
      onClick={() => onExpandedChange(true)}
    >
      <Search />
    </Button>
  );
}

/**
 * Header of the signed-in pages: the logo that leads home, the issue search and the user menu.
 * @param leading Slot before the logo, for the menu button of the page sidebar.
 * @param actions Slot before the user menu, for header buttons such as the notification bell.
 * @param onOpenHotkeys Called when the user picks «Горячие клавиши» in the user menu.
 */
export function AppHeader({
  leading,
  actions,
  onOpenHotkeys,
}: {
  leading?: ReactNode;
  actions?: ReactNode;
  onOpenHotkeys?: () => void;
}) {
  // Organization pages have a sidebar on the left edge, so the header spans the full width above it.
  const hasSidebar = Boolean(useParams().orgSlug);
  const wide = useMediaQuery('(min-width: 768px)');
  const [expanded, setExpanded] = useState(false);
  const { organization } = useCurrentOrganization();
  // The expanded search takes the whole row, so the logo and the menu step aside.
  // It only counts while the narrow field is really on screen.
  const searchExpanded = !wide && expanded && Boolean(organization);
  return (
    // The card of an issue lies above the header, so the header rises over it while the user searches.
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur has-[[cmdk-input]:focus]:z-51">
      <div
        className={cn(
          'mx-auto flex h-13 w-full items-center justify-between px-4 md:h-14 md:px-6',
          !hasSidebar && 'max-w-5xl',
        )}
      >
        {!searchExpanded && (
          <div className="flex items-center gap-2">
            {leading}
            <Link
              to="/"
              className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Logo />
            </Link>
          </div>
        )}
        <HeaderSearch wide={wide} expanded={expanded} onExpandedChange={setExpanded} />
        {!searchExpanded && (
          <div className="flex items-center gap-2">
            {actions}
            <UserMenu onOpenHotkeys={onOpenHotkeys} />
          </div>
        )}
      </div>
    </header>
  );
}
