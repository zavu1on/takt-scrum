import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH } from '@takt/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { sessionKeys, useAuthErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { toLocale } from '@/shared/i18n';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { PasswordInput } from '@/shared/ui/password-input';
import { signUpFormSchema, type SignUpFormValues } from '../model/sign-up-form';

interface SignUpFormProps {
  /** A fixed email, for example the one an invitation was sent to. The user cannot change it. */
  lockedEmail?: string;
  /** Runs after the account exists and the session is loaded. By default it opens onboarding. */
  onSignedUp?: () => Promise<void> | void;
}

export function SignUpForm({ lockedEmail, onSignedUp }: SignUpFormProps) {
  const { t, i18n } = useTranslation(['auth', 'common']);
  const authErrorText = useAuthErrorText();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: { name: '', email: lockedEmail ?? '', password: '' },
  });

  async function onSubmit(values: SignUpFormValues) {
    setServerError(null);
    const { error } = await authClient.signUp.email({
      name: values.name.trim(),
      email: values.email.trim().toLowerCase(),
      password: values.password,
      callbackURL: '/me/profile?emailVerified=true',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: toLocale(i18n.language),
    });
    if (error) {
      setServerError(authErrorText(error));
      return;
    }
    await queryClient.resetQueries({ queryKey: sessionKeys.all });
    if (onSignedUp) await onSignedUp();
    else await navigate('/onboarding');
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="sign-up-name">{t('common:fields.name')}</FieldLabel>
          <Input
            id="sign-up-name"
            autoComplete="name"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'sign-up-name-error' : undefined}
            {...register('name')}
          />
          {errors.name && <FormFieldError id="sign-up-name-error" message={errors.name.message} />}
        </Field>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="sign-up-email">{t('common:fields.email')}</FieldLabel>
          <Input
            id="sign-up-email"
            type="email"
            autoComplete="email"
            readOnly={lockedEmail !== undefined}
            className="read-only:bg-muted read-only:text-muted-foreground"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'sign-up-email-error' : undefined}
            {...register('email')}
          />
          {errors.email && (
            <FormFieldError id="sign-up-email-error" message={errors.email.message} />
          )}
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="sign-up-password">{t('common:fields.password')}</FieldLabel>
          <PasswordInput
            id="sign-up-password"
            autoComplete="new-password"
            placeholder={t('passwordPlaceholder', { min: PASSWORD_MIN_LENGTH })}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'sign-up-password-error' : undefined}
            {...register('password')}
          />
          {errors.password && (
            <FormFieldError id="sign-up-password-error" message={errors.password.message} />
          )}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <Button type="submit" disabled={isSubmitting}>
          {t('signUp.submit')}
        </Button>
      </FieldGroup>
    </form>
  );
}
