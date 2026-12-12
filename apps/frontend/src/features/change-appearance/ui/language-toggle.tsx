import { LOCALES, type Locale } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

interface LanguageToggleProps {
  value: Locale;
  onChange: (locale: Locale) => void;
  'aria-labelledby'?: string;
}

/** The choice of the interface language. Each name is written in its own language. */
export function LanguageToggle({ value, onChange, ...props }: LanguageToggleProps) {
  const { t } = useTranslation();

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      value={value}
      // Radix sends an empty value when the active item is pressed again, and that is ignored.
      onValueChange={(next) => isLocale(next) && onChange(next)}
      {...props}
    >
      {LOCALES.map((locale) => (
        <ToggleGroupItem
          key={locale}
          value={locale}
          className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          {t(`locale.${locale}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
