import type { ActiveSprint } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ProjectKeyBadge } from '@/entities/project';
import { activeSprintsQuery, SprintDaysLeftText, SprintProgressBars } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

interface ActiveSprintsProps {
  organization: { id: string; slug: string };
  /** The time zone of the organization. */
  timeZone: string;
}

interface SprintCardProps {
  card: ActiveSprint;
  orgSlug: string;
  timeZone: string;
}

function SprintCard({ card, orgSlug, timeZone }: SprintCardProps) {
  const { project, sprint, progress } = card;
  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-lg border p-4 transition-colors duration-(--duration-micro) hover:border-foreground/40">
      <div className="flex flex-col gap-1">
        <p className="text-sm wrap-anywhere text-muted-foreground">{project.name}</p>
        <h3 className="font-display text-lg leading-tight font-bold">
          {/* The link covers the whole card, also the progress bars below it. */}
          <Link
            to={`/o/${orgSlug}/p/${project.key}/sprints/${sprint.number}`}
            className="flex items-start gap-2 outline-none after:absolute after:inset-0 after:z-10 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            <ProjectKeyBadge projectKey={project.key} className="shrink-0" />{' '}
            <span className="min-w-0 wrap-anywhere">{sprint.name}</span>
          </Link>
        </h3>
      </div>
      {sprint.goal && <p className="wrap-anywhere">{sprint.goal}</p>}
      <p className="text-sm text-muted-foreground">
        <SprintDaysLeftText endDate={sprint.endDate} timeZone={timeZone} />
      </p>
      <div className="mt-auto">
        <SprintProgressBars progress={progress} />
      </div>
    </li>
  );
}

/** The cards of the section while it loads for the first time. */
function ActiveSprintsSkeleton() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {[0, 1].map((card) => (
        <Skeleton key={card} className="h-56 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** «Активные спринты» of the home: a card per active sprint in the order of the server. */
export function ActiveSprints({ organization, timeZone }: ActiveSprintsProps) {
  const { t } = useTranslation('organizations');
  const headingId = useId();
  const { data, isPending, isError, refetch, isRefetching } = useQuery(
    activeSprintsQuery(organization.id),
  );
  return (
    <section aria-labelledby={headingId} aria-busy={isPending} className="flex flex-col gap-3">
      <h2 id={headingId} className="font-display text-xl leading-tight font-bold">
        {t('home.sprints.title')}
      </h2>
      {isPending && <ActiveSprintsSkeleton />}
      {!data && isError && (
        <Alert variant="destructive">
          <AlertTitle>{t('home.sprints.error')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={isRefetching}
              onClick={() => void refetch()}
            >
              {t('home.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {data?.sprints.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-muted-foreground">
          {t('home.sprints.empty')}
        </p>
      )}
      {data && data.sprints.length > 0 && (
        <ul className="grid gap-3 lg:grid-cols-2">
          {data.sprints.map((card) => (
            <SprintCard
              key={card.sprint.id}
              card={card}
              orgSlug={organization.slug}
              timeZone={timeZone}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
