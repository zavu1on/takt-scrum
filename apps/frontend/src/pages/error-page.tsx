import { useTranslation } from 'react-i18next';
import { useRouteError } from 'react-router';
import { PageLoadError } from '@/shared/lib/page-load-error';
import { Button } from '@/shared/ui/button';

export function ErrorPage() {
  const { t } = useTranslation();
  const error = useRouteError();
  if (error instanceof PageLoadError) {
    return (
      <main className="flex flex-col items-start gap-3 p-4">
        <h1 className="text-xl font-semibold">{t('error.pageLoad.title')}</h1>
        <p className="text-muted-foreground">{t('error.pageLoad.description')}</p>
        <Button onClick={() => window.location.reload()}>{t('error.pageLoad.reload')}</Button>
      </main>
    );
  }

  const message = error instanceof Error ? error.message : t('error.unknown');

  return (
    <main className="p-4">
      <h1 className="text-xl font-semibold">{t('error.title')}</h1>
      <p className="text-muted-foreground">{message}</p>
    </main>
  );
}
