import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery, useProjectUpdates } from '@/entities/project';
import { retroKeys, retroQuery } from '@/entities/retro';
import { isSprintNumber, SprintNotFound } from '@/entities/sprint';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { RetroBoard } from '@/widgets/retro-board';
import { SprintReplay } from '@/widgets/sprint-replay';

function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-6">{children}</div>
  );
}

function RetroSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-5 w-32" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3 lg:gap-4">
        {[1, 2, 3].map((column) => (
          <div key={column} className="flex flex-col gap-3">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

function RetroNotCompleted({ sprintNumber }: { sprintNumber: string }) {
  const { t } = useTranslation('retro');
  return (
    <section className="flex flex-col items-start gap-4">
      <h2 className="font-display text-xl leading-tight font-bold">{t('notCompleted')}</h2>
      <Button asChild>
        <Link to={`../sprints/${sprintNumber}`}>{t('toSprint')}</Link>
      </Button>
    </section>
  );
}

/** `/o/:orgSlug/p/:projectKey/sprints/:sprintNumber/retro`: the retro board of a sprint. */
export function ProjectRetroPage() {
  const { t } = useTranslation('retro');
  const { projectKey = '', sprintNumber = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const validNumber = isSprintNumber(sprintNumber);
  const { data: project } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  const retro = useQuery({
    ...retroQuery(organization?.id ?? '', projectKey, sprintNumber),
    enabled: Boolean(organization) && validNumber,
  });
  const queryClient = useQueryClient();
  useProjectUpdates({
    organizationId: organization?.id ?? '',
    projectKey,
    kind: 'retro',
    enabled: Boolean(retro.data),
    queryKey: retroKeys.board(organization?.id ?? '', projectKey, sprintNumber),
    onChange: () =>
      void queryClient.invalidateQueries({
        queryKey: retroKeys.board(organization?.id ?? '', projectKey, sprintNumber),
      }),
  });
  if (!organization) return null;
  const unknown = retro.error instanceof ApiRequestError && retro.error.status === 404;
  if (!validNumber || unknown) {
    return (
      <PageContainer>
        <SprintNotFound />
      </PageContainer>
    );
  }
  if (
    retro.error instanceof ApiRequestError &&
    retro.error.apiError.code === 'SPRINT_NOT_COMPLETED'
  ) {
    return (
      <PageContainer>
        <RetroNotCompleted sprintNumber={sprintNumber} />
      </PageContainer>
    );
  }
  if (retro.error && !retro.data) {
    return (
      <PageContainer>
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void retro.refetch()}>
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      </PageContainer>
    );
  }
  if (!retro.data) {
    return (
      <PageContainer>
        <RetroSkeleton />
      </PageContainer>
    );
  }
  return (
    <PageContainer>
      <div className="flex flex-col items-start gap-2">
        <h2 className="font-display text-xl leading-tight font-bold wrap-anywhere">
          {t('title', { name: retro.data.sprint.name })}
        </h2>
        <Button asChild variant="link" className="h-auto p-0">
          <Link to={`../sprints/${retro.data.sprint.number}`}>{t('toSprint')}</Link>
        </Button>
      </div>
      <SprintReplay
        key={`replay/${organization.id}/${projectKey}/${sprintNumber}`}
        organizationId={organization.id}
        projectKey={projectKey}
        sprintNumber={sprintNumber}
      />
      {/* A new board for each retro: a draft or an open edit field must not move to another one. */}
      <RetroBoard
        key={`${organization.id}/${projectKey}/${sprintNumber}`}
        organizationId={organization.id}
        projectKey={projectKey}
        sprintNumber={sprintNumber}
        canJoin={hasProjectPermission(project, 'join_retro')}
        cards={retro.data.cards}
      />
    </PageContainer>
  );
}
