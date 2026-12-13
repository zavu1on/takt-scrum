import { useTranslation } from 'react-i18next';
import { useRouteError } from 'react-router';

export function ErrorPage() {
  const { t } = useTranslation();
  const error = useRouteError();
  const message = error instanceof Error ? error.message : t('error.unknown');

  return (
    <main className="p-4">
      <h1 className="text-xl font-semibold">{t('error.title')}</h1>
      <p className="text-muted-foreground">{message}</p>
    </main>
  );
}
