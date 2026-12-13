import { ListTodo } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** `/o/:orgSlug/p/:projectKey/backlog`: a placeholder until the backlog exists. */
export function ProjectBacklogPage() {
  const { t } = useTranslation('projects');
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 px-4 py-16 text-center md:px-6">
      <ListTodo aria-hidden className="size-8 text-muted-foreground" />
      <p className="text-muted-foreground">{t('project.backlogPlaceholder')}</p>
    </div>
  );
}
