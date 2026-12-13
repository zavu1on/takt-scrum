import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';

/** Shown when the address names an organization that is not in the list of the user. */
export function OrgNotFoundPage() {
  const { t } = useTranslation('organizations');
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-start gap-4 px-4 py-8 md:px-6">
      <h1 className="font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
        {t('notFound.title')}
      </h1>
      <p className="text-muted-foreground">{t('notFound.description')}</p>
      <Button asChild>
        <Link to="/">{t('notFound.action')}</Link>
      </Button>
    </section>
  );
}
