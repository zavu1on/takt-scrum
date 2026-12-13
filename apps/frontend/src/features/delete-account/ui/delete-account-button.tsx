import {
  type DeleteAccountRequest,
  type DeletionSoleOwnerDetails,
  deletionSoleOwnerDetailsSchema,
  profileErrorCodeSchema,
} from '@takt/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { authClient } from '@/shared/api/auth-client';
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
import { FieldError, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { PasswordInput } from '@/shared/ui/password-input';
import { useDeleteAccountMutation } from '../api/use-delete-account-mutation';

interface DeleteAccountButtonProps {
  /** A user with a password confirms with it, a user without one types the email. */
  hasPassword: boolean;
}

type DeletionError = 'passwordInvalid' | 'emailMismatch' | 'reauthRequired' | 'fallback';

/** Organizations that block the deletion because the user is their only owner. */
function soleOwnerOrganizations(error: Error): DeletionSoleOwnerDetails['organizations'] | null {
  if (!(error instanceof ApiRequestError) || error.apiError.code !== 'DELETION_SOLE_OWNER') {
    return null;
  }
  const parsed = deletionSoleOwnerDetailsSchema.safeParse(error.apiError.details);
  return parsed.success ? parsed.data.organizations : null;
}

function toDeletionError(error: Error): DeletionError {
  const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
  const parsed = profileErrorCodeSchema.safeParse(code);
  if (!parsed.success) return 'fallback';
  switch (parsed.data) {
    case 'DELETION_PASSWORD_INVALID':
      return 'passwordInvalid';
    case 'DELETION_EMAIL_MISMATCH':
      return 'emailMismatch';
    case 'DELETION_REAUTH_REQUIRED':
      return 'reauthRequired';
    default:
      return 'fallback';
  }
}

/** The «Удалить аккаунт» button with its confirmation dialog. */
export function DeleteAccountButton({ hasPassword }: DeleteAccountButtonProps) {
  const { t } = useTranslation('account');
  const { t: tCommon } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<DeletionError | null>(null);
  const [blocking, setBlocking] = useState<DeletionSoleOwnerDetails['organizations'] | null>(null);
  const { mutateAsync, isPending } = useDeleteAccountMutation();

  function onOpenChange(next: boolean) {
    if (isPending) return;
    setOpen(next);
    if (!next) {
      setValue('');
      setError(null);
      setBlocking(null);
    }
  }

  async function submit() {
    if (!value || isPending || error === 'reauthRequired') return;
    setError(null);
    setBlocking(null);
    const proof: DeleteAccountRequest = hasPassword ? { password: value } : { email: value.trim() };
    try {
      await mutateAsync(proof);
    } catch (e) {
      const organizations = soleOwnerOrganizations(e as Error);
      if (organizations) setBlocking(organizations);
      else setError(toDeletionError(e as Error));
      return;
    }
    // Forget every cached query so the next visitor never sees this user's data.
    queryClient.clear();
    await navigate('/login?accountDeleted=1');
  }

  async function signInAgain() {
    await authClient.signOut();
    queryClient.clear();
    await navigate(`/login?redirectTo=${encodeURIComponent('/me/account')}`);
  }

  const reauth = error === 'reauthRequired';
  const fieldError = error && !reauth ? t(`errors.${error}`) : null;

  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        {t('open')}
      </Button>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('dialog.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('dialog.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          {reauth ? (
            <div role="alert" className="flex flex-col items-start gap-3 text-sm">
              <p className="text-destructive">{t('errors.reauthRequired')}</p>
              <Button type="button" variant="outline" onClick={() => void signInAgain()}>
                {t('errors.reauthAction')}
              </Button>
            </div>
          ) : (
            <form
              className="flex flex-col gap-2"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <p className="text-sm text-muted-foreground">
                {hasPassword ? t('dialog.passwordPrompt') : t('dialog.emailPrompt')}
              </p>
              <FieldLabel htmlFor={fieldId}>
                {hasPassword ? tCommon('fields.password') : tCommon('fields.email')}
              </FieldLabel>
              {hasPassword ? (
                <PasswordInput
                  id={fieldId}
                  autoComplete="current-password"
                  value={value}
                  aria-invalid={!!fieldError}
                  aria-describedby={fieldError ? errorId : undefined}
                  onChange={(event) => setValue(event.target.value)}
                />
              ) : (
                <Input
                  id={fieldId}
                  type="email"
                  autoComplete="email"
                  value={value}
                  aria-invalid={!!fieldError}
                  aria-describedby={fieldError ? errorId : undefined}
                  onChange={(event) => setValue(event.target.value)}
                />
              )}
              {blocking && (
                <div role="alert" className="flex flex-col gap-1 text-sm animate-in fade-in">
                  <p className="text-destructive">{t('errors.soleOwner')}</p>
                  <ul className="flex flex-col gap-1">
                    {blocking.map((organization) => (
                      <li key={organization.slug}>
                        <Link
                          to={`/o/${organization.slug}/settings/general`}
                          className="break-words underline underline-offset-4"
                          onClick={() => setOpen(false)}
                        >
                          {organization.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {fieldError && (
                <FieldError id={errorId} className="animate-in fade-in">
                  {fieldError}
                </FieldError>
              )}
            </form>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!value || isPending || reauth}
              onClick={(event) => {
                // The dialog stays open until the server accepts the proof.
                event.preventDefault();
                void submit();
              }}
            >
              {t('dialog.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
