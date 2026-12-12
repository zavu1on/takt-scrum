import type { ReactNode } from 'react';
import { ChevronDown, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { SignOutMenuItem } from '@/features/sign-out';
import { useChangeAppearance } from '@/features/change-appearance';
import { cn } from '@/shared/lib/utils';
import type { Theme } from '@/shared/lib/theme';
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

function UserMenu() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const { mutate: changeAppearance } = useChangeAppearance();

  if (!user) return <Skeleton className="size-8 rounded-full" />;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="gap-1 rounded-full px-1">
          <UserAvatar user={user} />
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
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

/**
 * Header of the signed-in pages: the logo that leads home and the user menu.
 * @param leading Slot before the logo, for the menu button of the page sidebar.
 */
export function AppHeader({ leading }: { leading?: ReactNode }) {
  // Organization pages have a sidebar on the left edge, so the header spans the full width above it.
  const hasSidebar = Boolean(useParams().orgSlug);
  return (
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
      <div
        className={cn(
          'mx-auto flex h-13 w-full items-center justify-between px-4 md:h-14 md:px-6',
          !hasSidebar && 'max-w-5xl',
        )}
      >
        <div className="flex items-center gap-2">
          {leading}
          <Link
            to="/"
            className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Logo />
          </Link>
        </div>
        <UserMenu />
      </div>
    </header>
  );
}
