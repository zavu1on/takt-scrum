import type { Sprint } from '@takt/contracts';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { CompleteSprintDialog } from './complete-sprint-dialog';

interface CompleteSprintButtonProps {
  organizationId: string;
  projectKey: string;
  sprint: Sprint;
  /** Called when the sprint is completed, by this user or by someone else. */
  onCompleted: () => void;
  /**
   * Tells that the dialog has opened or closed. A caller that shows the button only for an active
   * sprint must keep it while the dialog is open: the dialog reports the completion by others.
   */
  onOpenChange: (open: boolean) => void;
}

/** The «Завершить спринт» button of the active sprint. It opens the dialog with the summary. */
export function CompleteSprintButton({ onOpenChange, ...dialogProps }: CompleteSprintButtonProps) {
  const { t } = useTranslation('sprints');
  const [open, setOpen] = useState(false);
  function changeOpen(next: boolean) {
    setOpen(next);
    onOpenChange(next);
  }
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => changeOpen(true)}>
        <CircleCheck />
        {t('complete.button')}
      </Button>
      <CompleteSprintDialog {...dialogProps} open={open} onOpenChange={changeOpen} />
    </>
  );
}
