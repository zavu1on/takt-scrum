import { LOCALES, type Locale } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Language switcher for guests. `LocaleSync` stores the choice in the browser and sets `<html lang>`. */
export function SwitchLocale() {
  const { t, i18n } = useTranslation();

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      aria-label={t('locale.label')}
      value={i18n.language}
      // Radix sends an empty value when the active item is pressed again, and that is ignored.
      onValueChange={(value) => isLocale(value) && void i18n.changeLanguage(value)}
    >
      {LOCALES.map((locale) => (
        <ToggleGroupItem key={locale} value={locale}>
          {t(`locale.${locale}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
