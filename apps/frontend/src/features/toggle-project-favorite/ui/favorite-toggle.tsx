import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { useToggleProjectFavorite } from '../api/use-toggle-project-favorite';

interface FavoriteToggleProps {
  organizationId: string;
  project: { key: string; isFavorite: boolean };
  className?: string;
}

/** The star of a project. It is pressed while the project is a favorite of the current user. */
export function FavoriteToggle({ organizationId, project, className }: FavoriteToggleProps) {
  const { t } = useTranslation('projects');
  const { mutate } = useToggleProjectFavorite(organizationId);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-pressed={project.isFavorite}
      aria-label={t(project.isFavorite ? 'favorite.remove' : 'favorite.add')}
      onClick={() => mutate({ projectKey: project.key, isFavorite: !project.isFavorite })}
    >
      <Star className={cn(project.isFavorite && 'fill-current text-warning')} />
    </Button>
  );
}
