import { SquareTerminal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { ariaKeyShortcuts, formatHotkey } from '@/shared/lib/hotkeys';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { useCommandPalette } from './command-palette-provider';

/** The button of the header that opens the palette. It shows only on `/o/:orgSlug/*`. */
export function CommandPaletteTrigger() {
  const { t } = useTranslation('palette');
  const { organization } = useCurrentOrganization();
  // The wizard of a new organization has a slug too, but it has no palette.
  const isOrganizationPage = useMatch('/o/:orgSlug/*') !== null;
  const { isOpen, setOpen, triggerRef } = useCommandPalette();

  if (!isOrganizationPage || !organization) return null;
  return (
    <Button
      ref={triggerRef}
      variant="ghost"
      size="icon"
      className="lg:w-auto lg:gap-1.5 lg:px-2"
      aria-keyshortcuts={ariaKeyShortcuts('mod+k')}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={() => setOpen(true)}
    >
      <SquareTerminal aria-hidden />
      <span className="sr-only">{t('title')}</span>
      {/* The keys are a hint for the eye. Screen readers get them from `aria-keyshortcuts`. */}
      <Kbd aria-hidden className="hidden lg:inline-flex">
        {formatHotkey('mod+k')}
      </Kbd>
    </Button>
  );
}
