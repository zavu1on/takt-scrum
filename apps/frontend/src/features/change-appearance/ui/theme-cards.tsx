import { THEMES, type Theme } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { RadioGroup, RadioGroupItem } from '@/shared/ui/radio-group';

const LABEL_KEYS = {
  light: 'appearance.themeLight',
  dark: 'appearance.themeDark',
  system: 'appearance.themeSystem',
} as const satisfies Record<Theme, string>;

const ORDER = ['light', 'dark', 'system'] as const satisfies readonly Theme[];

function isTheme(value: string): value is Theme {
  return (THEMES as readonly string[]).includes(value);
}

/** A tiny interface drawn with the tokens of one scheme, whatever the page theme is. */
function Miniature({ scheme }: { scheme: 'light' | 'dark' }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex h-full flex-1 flex-col gap-1.5 bg-background p-2',
        scheme === 'light' ? 'preview-light' : 'preview-dark',
      )}
    >
      <div className="flex items-center gap-1">
        <span className="size-2 rounded-full bg-primary" />
        <span className="h-1.5 w-8 rounded-full bg-foreground/70" />
      </div>
      <div className="flex flex-1 gap-1.5">
        <div className="flex w-1/4 flex-col gap-1">
          <span className="h-1.5 rounded-full bg-primary" />
          <span className="h-1.5 rounded-full bg-muted-foreground/40" />
          <span className="h-1.5 rounded-full bg-muted-foreground/40" />
        </div>
        <div className="flex flex-1 flex-col gap-1 rounded-sm border border-border bg-card p-1.5">
          <span className="h-1.5 w-2/3 rounded-full bg-foreground/70" />
          <span className="h-1.5 w-full rounded-full bg-muted-foreground/40" />
          <span className="h-1.5 w-1/2 rounded-full bg-muted-foreground/40" />
        </div>
      </div>
    </div>
  );
}

function Preview({ theme }: { theme: Theme }) {
  if (theme === 'system') {
    // Two halves: the left one is light, the right one is dark.
    return (
      <div className="flex h-full">
        <div className="w-1/2 overflow-hidden">
          <div className="h-full w-[200%]">
            <Miniature scheme="light" />
          </div>
        </div>
        <div className="w-1/2 overflow-hidden">
          <div className="ml-[-100%] h-full w-[200%]">
            <Miniature scheme="dark" />
          </div>
        </div>
      </div>
    );
  }
  return <Miniature scheme={theme} />;
}

interface ThemeCardsProps {
  value: Theme;
  onChange: (theme: Theme) => void;
  'aria-labelledby'?: string;
}

/** The choice of the theme as three cards with a miniature of the interface. */
export function ThemeCards({ value, onChange, ...props }: ThemeCardsProps) {
  const { t } = useTranslation('profile');
  const baseId = useId();

  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => isTheme(next) && onChange(next)}
      className="grid-cols-1 gap-3 sm:grid-cols-3"
      {...props}
    >
      {ORDER.map((theme) => {
        const id = `${baseId}-${theme}`;
        return (
          <label
            key={theme}
            htmlFor={id}
            className="group/theme flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-card transition-[box-shadow,border-color] duration-(--duration-micro) hover:border-border-strong has-data-[state=checked]:border-primary has-data-[state=checked]:ring-2 has-data-[state=checked]:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <span className="block h-20 overflow-hidden border-b">
              <Preview theme={theme} />
            </span>
            <span className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium">
              <RadioGroupItem id={id} value={theme} />
              {t(LABEL_KEYS[theme])}
            </span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
