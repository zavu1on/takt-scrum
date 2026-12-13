import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuthErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { PasswordInput } from '@/shared/ui/password-input';
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
} from '../model/change-password-form';

interface ChangePasswordFormProps {
  /** The form lives inside an expandable row. Opening focuses the field, closing resets the form. */
  open: boolean;
  onDone: () => void;
  onCancel: () => void;
}

/** Changes the password of a user who has one. Better Auth rotates the session cookie itself. */
export function ChangePasswordForm({ open, onDone, onCancel }: ChangePasswordFormProps) {
  const { t } = useTranslation('security');
  const authErrorText = useAuthErrorText();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  useEffect(() => {
    if (open) setFocus('currentPassword');
    else {
      reset();
      setServerError(null);
    }
  }, [open, reset, setFocus]);

  async function onSubmit(values: ChangePasswordFormValues) {
    setServerError(null);
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    if (error) {
      setServerError(authErrorText(error));
      return;
    }
    toast.success(t('changePassword.done'));
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.currentPassword}>
          <FieldLabel htmlFor="change-password-current">{t('changePassword.current')}</FieldLabel>
          <PasswordInput
            id="change-password-current"
            autoComplete="current-password"
            aria-invalid={!!errors.currentPassword}
            aria-describedby={errors.currentPassword ? 'change-password-current-error' : undefined}
            {...register('currentPassword')}
          />
          {errors.currentPassword && (
            <FormFieldError
              id="change-password-current-error"
              message={errors.currentPassword.message}
            />
          )}
        </Field>
        <Field data-invalid={!!errors.newPassword}>
          <FieldLabel htmlFor="change-password-new">{t('changePassword.new')}</FieldLabel>
          <PasswordInput
            id="change-password-new"
            autoComplete="new-password"
            aria-invalid={!!errors.newPassword}
            aria-describedby={errors.newPassword ? 'change-password-new-error' : undefined}
            {...register('newPassword')}
          />
          {errors.newPassword && (
            <FormFieldError id="change-password-new-error" message={errors.newPassword.message} />
          )}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {t('changePassword.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
