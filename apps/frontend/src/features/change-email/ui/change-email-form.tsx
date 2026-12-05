import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { authErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { changeEmailFormSchema, type ChangeEmailFormValues } from '../model/change-email-form';

/** Requests an email change. The answer is the same for a free and a taken address. */
export function ChangeEmailForm() {
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangeEmailFormValues>({
    resolver: zodResolver(changeEmailFormSchema),
    defaultValues: { newEmail: '' },
  });

  async function onSubmit(values: ChangeEmailFormValues) {
    setServerError(null);
    setDone(false);
    const { error } = await authClient.changeEmail({
      newEmail: values.newEmail.trim().toLowerCase(),
      callbackURL: '/onboarding',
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
        <Field data-invalid={!!errors.newEmail}>
          <FieldLabel htmlFor="change-email-new">Новый email</FieldLabel>
          <Input
            id="change-email-new"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.newEmail}
            aria-describedby={errors.newEmail ? 'change-email-new-error' : undefined}
            {...register('newEmail')}
          />
          {errors.newEmail && (
            <FieldError id="change-email-new-error">{errors.newEmail.message}</FieldError>
          )}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        {done && (
          <p role="status" className="text-sm">
            Проверьте почту, чтобы подтвердить смену email
          </p>
        )}
        <Button type="submit" disabled={isSubmitting}>
          Сменить email
        </Button>
      </FieldGroup>
    </form>
  );
}
