import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH } from '@takt/contracts';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useAuthErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { PasswordInput } from '@/shared/ui/password-input';
import {
  resetPasswordFormSchema,
  type ResetPasswordFormValues,
} from '../model/reset-password-form';

interface ResetPasswordFormProps {
  token: string;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const { t } = useTranslation('auth');
  const authErrorText = useAuthErrorText();
  const navigate = useNavigate();
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { newPassword: '' },
  });

  async function onSubmit(values: ResetPasswordFormValues) {
    setServerErrorCode(null);
    const { error } = await authClient.resetPassword({ newPassword: values.newPassword, token });
    if (error) {
      setServerErrorCode(error.code ?? 'UNKNOWN');
      return;
    }
    await navigate('/login?passwordReset=1');
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.newPassword}>
          <FieldLabel htmlFor="reset-new-password">{t('reset.newPassword')}</FieldLabel>
          <PasswordInput
            id="reset-new-password"
            autoComplete="new-password"
            placeholder={t('passwordPlaceholder', { min: PASSWORD_MIN_LENGTH })}
            aria-invalid={!!errors.newPassword}
            aria-describedby={errors.newPassword ? 'reset-new-password-error' : undefined}
            {...register('newPassword')}
          />
          {errors.newPassword && (
            <FormFieldError id="reset-new-password-error" message={errors.newPassword.message} />
          )}
        </Field>
        {serverErrorCode && (
          <FieldError role="alert">
            {authErrorText({ code: serverErrorCode })}
            {serverErrorCode === 'INVALID_TOKEN' && (
              <Link to="/forgot" className="mt-1 block underline underline-offset-4">
                {t('reset.requestNew')}
              </Link>
            )}
          </FieldError>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {t('reset.submit')}
        </Button>
      </FieldGroup>
    </form>
  );
}
