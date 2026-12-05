import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { authErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { PasswordInput } from '@/shared/ui/password-input';
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
} from '../model/change-password-form';

/** Changes the password of a user who has one. Better Auth rotates the session cookie itself. */
export function ChangePasswordForm() {
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  async function onSubmit(values: ChangePasswordFormValues) {
    setServerError(null);
    setDone(false);
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    if (error) {
      setServerError(authErrorText(error.code));
      return;
    }
    reset();
    setDone(true);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.currentPassword}>
          <FieldLabel htmlFor="change-password-current">Текущий пароль</FieldLabel>
          <PasswordInput
            id="change-password-current"
            autoComplete="current-password"
            aria-invalid={!!errors.currentPassword}
            aria-describedby={errors.currentPassword ? 'change-password-current-error' : undefined}
            {...register('currentPassword')}
          />
          {errors.currentPassword && (
            <FieldError id="change-password-current-error">
              {errors.currentPassword.message}
            </FieldError>
          )}
        </Field>
        <Field data-invalid={!!errors.newPassword}>
          <FieldLabel htmlFor="change-password-new">Новый пароль</FieldLabel>
          <PasswordInput
            id="change-password-new"
            autoComplete="new-password"
            aria-invalid={!!errors.newPassword}
            aria-describedby={errors.newPassword ? 'change-password-new-error' : undefined}
            {...register('newPassword')}
          />
          {errors.newPassword && (
            <FieldError id="change-password-new-error">{errors.newPassword.message}</FieldError>
          )}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        {done && (
          <p role="status" className="text-sm">
            Пароль изменён
          </p>
        )}
        <Button type="submit" disabled={isSubmitting}>
          Сменить пароль
        </Button>
      </FieldGroup>
    </form>
  );
}
