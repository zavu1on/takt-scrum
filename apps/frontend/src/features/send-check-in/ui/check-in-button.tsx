import type { Sprint } from '@takt/contracts';
import { ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogTrigger } from '@/shared/ui/dialog';
import { useIsSendingCheckIn } from '../api/use-send-check-in-mutation';
import { CheckInDialogContent } from './check-in-dialog';

interface CheckInButtonProps {
  organizationId: string;
  projectKey: string;
  sprint: Pick<Sprint, 'id' | 'name'>;
  /**
   * The accessible name, for a place where «Чек-ин» alone does not tell which sprint it is. It has
   * to start with the visible text.
   */
  label?: string;
  /**
   * Tells that the dialog has opened or closed. A caller that shows the button only while a check-in
   * is possible must keep it while the dialog is open, or the typed answers would be lost.
   */
  onOpenChange: (open: boolean) => void;
  /**
   * Called before the dialog closes, when the check-in of today exists. The button is about to
   * disappear, so the caller moves the focus.
   */
  onSent: () => void;
}

/** The «Чек-ин» button of an active sprint. It opens the form in a dialog. */
export function CheckInButton({ label, onOpenChange, ...dialogProps }: CheckInButtonProps) {
  const { t } = useTranslation('checkIns');
  const [open, setOpen] = useState(false);
  const sending = useIsSendingCheckIn(dialogProps.sprint.id);
  function changeOpen(next: boolean) {
    setOpen(next);
    onOpenChange(next);
  }
  return (
    // The user cannot leave the dialog while the request runs. This guards Esc and a click outside.
    <Dialog open={open} onOpenChange={(next) => !sending && changeOpen(next)}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={label}>
          <ClipboardCheck />
          {t('button')}
        </Button>
      </DialogTrigger>
      {/* Radix unmounts the content on close, so every opening reads the draft again. */}
      <CheckInDialogContent {...dialogProps} onClose={() => changeOpen(false)} />
    </Dialog>
  );
}
