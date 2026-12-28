import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { retroQuery } from '@/entities/retro';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

interface SprintRetroProps {
  organizationId: string;
  projectKey: string;
  sprintNumber: number;
  /** Tells whether the user has the `join_retro` permission. */
  canJoin: boolean;
}

/**
 * The block «Ретро» of a completed sprint: the way to the retro board. It reads the whole retro, so
 * the board then opens from the cache.
 */
export function SprintRetro({
  organizationId,
  projectKey,
  sprintNumber,
  canJoin,
}: SprintRetroProps) {
  const { t } = useTranslation('retro');
  const headingId = useId();
  const retro = useQuery(retroQuery(organizationId, projectKey, String(sprintNumber)));
  // Only someone who may add a card is asked to start. An unknown number of cards asks nobody.
  const offers = canJoin && retro.data?.cards.length === 0;
  return (
    <section aria-labelledby={headingId} className="flex flex-col items-start gap-3">
      <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
        {t('block.title')}
      </h3>
      {retro.isPending ? (
        <div aria-busy="true">
          <Skeleton className="h-7 w-32" />
        </div>
      ) : (
        <>
          {offers && <p className="text-muted-foreground">{t('block.offer')}</p>}
          <Button asChild size="sm">
            <Link to={`../sprints/${sprintNumber}/retro`}>
              {offers ? t('block.start') : t('block.open')}
            </Link>
          </Button>
        </>
      )}
    </section>
  );
}
