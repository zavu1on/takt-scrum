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
import { Input } from '@/shared/ui/input';
import { changeEmailFormSchema, type ChangeEmailFormValues } from '../model/change-email-form';

interface ChangeEmailFormProps {
  /** The form lives inside an expandable row. Opening focuses the field, closing resets the form. */
  open: boolean;
  onDone: () => void;
  onCancel: () => void;
}

/** Requests an email change. The answer is the same for a free and a taken address. */
export function ChangeEmailForm({ open, onDone, onCancel }: ChangeEmailFormProps) {
  const { t } = useTranslation('security');
  const authErrorText = useAuthErrorText();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ChangeEmailFormValues>({
    resolver: zodResolver(changeEmailFormSchema),
    defaultValues: { newEmail: '' },
  });

  useEffect(() => {
    if (open) setFocus('newEmail');
    else {
      reset();
      setServerError(null);
    }
  }, [open, reset, setFocus]);

  async function onSubmit(values: ChangeEmailFormValues) {
    setServerError(null);
    const { error } = await authClient.changeEmail({
      newEmail: values.newEmail.trim().toLowerCase(),
      callbackURL: '/me/security',
    });
    if (error) {
      setServerError(authErrorText(error));
      return;
    }
    toast.success(t('changeEmail.done'));
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.newEmail}>
          <FieldLabel htmlFor="change-email-new">{t('changeEmail.newEmail')}</FieldLabel>
          <Input
            id="change-email-new"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.newEmail}
            aria-describedby={errors.newEmail ? 'change-email-new-error' : undefined}
            {...register('newEmail')}
          />
          {errors.newEmail && (
            <FormFieldError id="change-email-new-error" message={errors.newEmail.message} />
          )}
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <p className="text-sm text-muted-foreground">{t('changeEmail.hint')}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {t('changeEmail.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
