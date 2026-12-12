import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '@/entities/session';
import { LanguageToggle, ThemeCards, useChangeAppearance } from '@/features/change-appearance';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** The appearance section of the settings: the theme and the language. A choice applies at once. */
export function AppearanceSettings() {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation();
  const { data: user } = useCurrentUser();
  const { mutate } = useChangeAppearance();

  if (!user) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  return (
    <section aria-labelledby="appearance-heading" className="flex flex-col gap-4">
      <h2 id="appearance-heading" className="text-lg font-semibold">
        {tCommon('settings.sections.appearance')}
      </h2>
      <Card>
        <CardHeader>
          <CardTitle id="appearance-theme">{t('appearance.themeTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <ThemeCards
            aria-labelledby="appearance-theme"
            value={user.theme}
            onChange={(theme) => mutate({ theme })}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle id="appearance-language">{t('appearance.languageTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <LanguageToggle
            aria-labelledby="appearance-language"
            value={user.locale}
            onChange={(locale) => mutate({ locale })}
          />
          <p className="text-sm text-muted-foreground">{t('appearance.languageHint')}</p>
        </CardContent>
      </Card>
    </section>
  );
}
