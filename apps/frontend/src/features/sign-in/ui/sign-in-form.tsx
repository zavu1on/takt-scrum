import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { authErrorText, sessionKeys } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { safeRedirectPath } from '@/shared/lib/safe-redirect-path';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { PasswordInput } from '@/shared/ui/password-input';
import { signInFormSchema, type SignInFormValues } from '../model/sign-in-form';

export function SignInForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(signInFormSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });

  async function onSubmit(values: SignInFormValues) {
    setServerError(null);
    const { error } = await authClient.signIn.email({
      email: values.email.trim().toLowerCase(),
      password: values.password,
      rememberMe: values.rememberMe,
    });
    if (error) {
      setServerError(authErrorText(error.code));
      return;
    }
    queryClient.removeQueries({ queryKey: sessionKeys.all });
    await navigate(safeRedirectPath(searchParams.get('redirectTo')) ?? '/onboarding');
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="sign-in-email">Email</FieldLabel>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'sign-in-email-error' : undefined}
            {...register('email')}
          />
          {errors.email && <FieldError id="sign-in-email-error">{errors.email.message}</FieldError>}
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="sign-in-password">Пароль</FieldLabel>
          <PasswordInput
            id="sign-in-password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'sign-in-password-error' : undefined}
            {...register('password')}
          />
          {errors.password && (
            <FieldError id="sign-in-password-error">{errors.password.message}</FieldError>
          )}
        </Field>
        <Field orientation="horizontal">
          <Controller
            control={control}
            name="rememberMe"
            render={({ field }) => (
              <Checkbox
                id="sign-in-remember-me"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <FieldLabel htmlFor="sign-in-remember-me">Запомнить меня</FieldLabel>
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <Button type="submit" disabled={isSubmitting}>
          Войти
        </Button>
      </FieldGroup>
    </form>
  );
}
