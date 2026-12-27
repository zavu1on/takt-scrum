import type { ActiveSprint, TodayCheckInsResponse } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { todayCheckInsQuery } from '@/entities/check-in';
import { ProjectKeyBadge } from '@/entities/project';
import { PulseReadingLine } from '@/entities/pulse';
import { activeSprintsQuery, SprintDaysLeftText, SprintProgressBars } from '@/entities/sprint';
import { CheckInButton } from '@/features/send-check-in';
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
  organization: ActiveSprintsProps['organization'];
  timeZone: string;
  /** Today's check-in of the sprint. Without it the card has neither the button nor the mark. */
  checkIn: TodayCheckInsResponse['sprints'][number]['state'] | undefined;
  /** Tells whether the check-in form of this sprint is open. */
  checkingIn: boolean;
  onCheckInOpenChange: (open: boolean) => void;
}

function SprintCard({
  card,
  organization,
  timeZone,
  checkIn,
  checkingIn,
  onCheckInOpenChange,
}: SprintCardProps) {
  const { t } = useTranslation('checkIns');
  const { project, sprint, progress, pulse } = card;
  // A refetch can forbid the check-in while the form is open. The button holds the dialog, so it
  // stays until the dialog closes, or the typed answers would disappear.
  const showButton = checkingIn || checkIn === 'available';
  // The mark takes the place of the button, so the focus moves to the link of the card.
  const link = useRef<HTMLAnchorElement>(null);
  const focusLink = useRef(false);
  useEffect(() => {
    if (!focusLink.current || showButton) return;
    focusLink.current = false;
    link.current?.focus();
  }, [showButton]);
  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-lg border p-4 transition-colors duration-(--duration-micro) hover:border-foreground/40">
      <div className="flex flex-col gap-1">
        <p className="text-sm wrap-anywhere text-muted-foreground">{project.name}</p>
        <h3 className="font-display text-lg leading-tight font-bold">
          {/* The link covers the whole card, also the progress bars below it. */}
          <Link
            ref={link}
            to={`/o/${organization.slug}/p/${project.key}/sprints/${sprint.number}`}
            className="flex items-start gap-2 outline-none after:absolute after:inset-0 after:z-10 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            <ProjectKeyBadge projectKey={project.key} className="shrink-0" />{' '}
            <span className="min-w-0 wrap-anywhere">{sprint.name}</span>
          </Link>
        </h3>
      </div>
      {sprint.goal && <p className="wrap-anywhere">{sprint.goal}</p>}
      {/* As high as the button, so the card does not jump when the check-in state arrives. */}
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <SprintDaysLeftText endDate={sprint.endDate} timeZone={timeZone} />
        </p>
        {showButton && (
          // Above the area of the link that covers the card.
          <div className="relative z-20">
            <CheckInButton
              organizationId={organization.id}
              projectKey={project.key}
              sprint={sprint}
              label={t('buttonOf', { project: project.key, sprint: sprint.name })}
              onOpenChange={onCheckInOpenChange}
              onSent={() => {
                focusLink.current = true;
              }}
            />
          </div>
        )}
        {!showButton && checkIn === 'sent' && (
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <CircleCheck aria-hidden className="size-4" />
            {t('done')}
          </p>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <PulseReadingLine reading={pulse} className="text-sm" />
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
        // The progress bars of a card stand in one column below `sm`, so it is higher there.
        <Skeleton key={card} className="h-72 w-full rounded-lg sm:h-59" />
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
  // Read apart from the cards: they work without it, so its errors are not shown.
  const today = useQuery(todayCheckInsQuery(organization.id));
  // The card whose check-in form is open. A refetch can drop its sprint from the list, for example
  // when another member completes it, and the form has to survive that.
  const [checkingIn, setCheckingIn] = useState<{ card: ActiveSprint; index: number }>();
  const cards = [...(data?.sprints ?? [])];
  if (checkingIn && !cards.some(({ sprint }) => sprint.id === checkingIn.card.sprint.id)) {
    cards.splice(checkingIn.index, 0, checkingIn.card);
  }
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
      {data && cards.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-muted-foreground">
          {t('home.sprints.empty')}
        </p>
      )}
      {cards.length > 0 && (
        <ul className="grid gap-3 lg:grid-cols-2">
          {cards.map((card, index) => (
            <SprintCard
              key={card.sprint.id}
              card={card}
              organization={organization}
              timeZone={timeZone}
              checkIn={
                today.data?.sprints.find(({ sprintId }) => sprintId === card.sprint.id)?.state
              }
              checkingIn={checkingIn?.card.sprint.id === card.sprint.id}
              onCheckInOpenChange={(open) => setCheckingIn(open ? { card, index } : undefined)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
