import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { CreateSprintDialog } from './create-sprint-dialog';

interface CreateSprintButtonProps {
  organizationId: string;
  projectKey: string;
}

/** The «Создать спринт» button that opens the dialog of a new sprint. */
export function CreateSprintButton({ organizationId, projectKey }: CreateSprintButtonProps) {
  const { t } = useTranslation('sprints');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Plus />
        {t('create.button')}
      </Button>
      <CreateSprintDialog
        organizationId={organizationId}
        projectKey={projectKey}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
