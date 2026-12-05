import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { authErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import {
  forgotPasswordFormSchema,
  type ForgotPasswordFormValues,
} from '../model/forgot-password-form';

const SENT_TEXT =
  'Если аккаунт с таким email существует, мы отправили на него ссылку для восстановления пароля';

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(values: ForgotPasswordFormValues) {
    setServerError(null);
    // The backend builds the link itself (/reset/:token), so redirectTo is not used for it.
    const { error } = await authClient.requestPasswordReset({
      email: values.email.trim().toLowerCase(),
      redirectTo: '/reset',
    });
    if (error) {
      setServerError(authErrorText(error.code));
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <p role="status" className="text-sm">
        {SENT_TEXT}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="forgot-email">Email</FieldLabel>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'forgot-email-error' : undefined}
            {...register('email')}
          />
          {errors.email && <FieldError id="forgot-email-error">{errors.email.message}</FieldError>}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <Button type="submit" disabled={isSubmitting}>
          Отправить ссылку
        </Button>
      </FieldGroup>
    </form>
  );
}
