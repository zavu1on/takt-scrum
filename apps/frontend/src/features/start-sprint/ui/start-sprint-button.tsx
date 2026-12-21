import type { BacklogResponse, SprintBacklogSection } from '@takt/contracts';
import { Play } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sprintStartBlocker } from '@/entities/sprint';
import { Button } from '@/shared/ui/button';
import { StartSprintDialog } from './start-sprint-dialog';

interface StartSprintButtonProps {
  organizationId: string;
  projectKey: string;
  section: SprintBacklogSection;
  backlog: BacklogResponse;
}

/**
 * The «Начать спринт» button of a planned sprint. It stays visible when the start is impossible,
 * but it is disabled and the reason stands next to it.
 */
export function StartSprintButton({
  organizationId,
  projectKey,
  section,
  backlog,
}: StartSprintButtonProps) {
  const { t } = useTranslation('sprints');
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const blocker = sprintStartBlocker(section, backlog);
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {blocker && (
        <span id={reasonId} className="text-sm text-muted-foreground">
          {t(`start.blocked.${blocker}`)}
        </span>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={blocker !== null}
        aria-describedby={blocker ? reasonId : undefined}
        onClick={() => setOpen(true)}
      >
        <Play />
        {t('start.button')}
      </Button>
      <StartSprintDialog
        organizationId={organizationId}
        projectKey={projectKey}
        section={section}
        velocity={backlog.velocity}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}
