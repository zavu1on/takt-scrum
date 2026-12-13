import { ORG_LOGO_MAX_BYTES, ORG_LOGO_MIME_TYPES } from '@takt/contracts';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { OrganizationLogo } from '@/entities/organization';
import { ApiRequestError } from '@/shared/api/http';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import {
  useRemoveOrganizationLogo,
  useUploadOrganizationLogo,
} from '../api/use-organization-logo-mutations';

const isAllowedType = (type: string) => (ORG_LOGO_MIME_TYPES as readonly string[]).includes(type);

interface ChangeOrganizationLogoProps {
  organization: { id: string; name: string; logoUrl: string | null };
  /** Owners and admins change the logo. Members only see it. */
  canEdit: boolean;
}

/** The logo preview with «Загрузить» and «Удалить». The type and the size are checked before the upload. */
export function ChangeOrganizationLogo({ organization, canEdit }: ChangeOrganizationLogoProps) {
  const { t } = useTranslation('organizations');
  const inputRef = useRef<HTMLInputElement>(null);
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const upload = useUploadOrganizationLogo(organization.id);
  const remove = useRemoveOrganizationLogo(organization.id);

  async function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so that choosing the same file again fires the event again.
    event.target.value = '';
    if (!file) return;
    if (!isAllowedType(file.type) || file.size > ORG_LOGO_MAX_BYTES) {
      toast.error(t('settings.logo.invalidFile'));
      return;
    }
    try {
      await upload.mutateAsync(file);
      toast.success(t('settings.logo.uploaded'));
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      if (code === 'LOGO_TOO_LARGE') toast.error(t('settings.logo.tooLarge'));
      else if (code === 'LOGO_INVALID_IMAGE') toast.error(t('settings.logo.invalidImage'));
      else toast.error(t('settings.logo.failed'));
    }
  }

  async function onRemove() {
    try {
      await remove.mutateAsync();
      toast.success(t('settings.logo.removed'));
    } catch {
      toast.error(t('settings.logo.removeFailed'));
    } finally {
      setConfirmOpen(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <OrganizationLogo organization={organization} className="size-16 text-xl" />
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">{t('settings.logo.title')}</h3>
        {canEdit && (
          <>
            <p className="text-sm text-muted-foreground">{t('settings.logo.hint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                ref={inputRef}
                type="file"
                hidden
                accept={ORG_LOGO_MIME_TYPES.join(',')}
                data-testid="organization-logo-file-input"
                onChange={(event) => void onFileChosen(event)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={upload.isPending}
                onClick={() => inputRef.current?.click()}
              >
                {upload.isPending ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Upload data-icon="inline-start" />
                )}
                {t('settings.logo.upload')}
              </Button>
              {organization.logoUrl && (
                <Button type="button" variant="ghost" onClick={() => setConfirmOpen(true)}>
                  <Trash2 data-icon="inline-start" />
                  {t('settings.logo.remove')}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      <AlertDialog
        open={isConfirmOpen}
        onOpenChange={(next) => !remove.isPending && setConfirmOpen(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.logo.removeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settings.logo.removeDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('settings.logo.removeCancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                // The dialog closes itself after the request, so the button can show the pending state.
                event.preventDefault();
                void onRemove();
              }}
            >
              {t('settings.logo.removeConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
