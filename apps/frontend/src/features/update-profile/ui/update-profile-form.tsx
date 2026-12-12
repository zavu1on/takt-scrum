import { zodResolver } from '@hookform/resolvers/zod';
import type { CurrentUserResponse } from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useBlocker } from 'react-router';
import { toast } from 'sonner';
import { browserTimezone } from '@/shared/lib/timezones';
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
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { StickyActionBar } from '@/shared/ui/sticky-action-bar';
import { TimezonePicker } from '@/shared/ui/timezone-picker';
import { useUpdateProfileMutation } from '../api/use-update-profile-mutation';
import { profileFormSchema, type ProfileFormValues } from '../model/profile-form';

interface UpdateProfileFormProps {
  user: CurrentUserResponse;
}

/** Form of the name and the time zone. Email is shown for reading and changed in the security section. */
export function UpdateProfileForm({ user }: UpdateProfileFormProps) {
  const { t } = useTranslation('profile');
  const {
    register,
    control,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isValid, dirtyFields },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    mode: 'onChange',
    defaultValues: { name: user.name, timezone: user.timezone },
  });

  const { mutateAsync, isPending } = useUpdateProfileMutation();

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && currentLocation.pathname !== nextLocation.pathname,
  );

  // The browser asks by itself when the tab is closed or reloaded.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  async function onSubmit(values: ProfileFormValues) {
    const changes = {
      ...(dirtyFields.name && { name: values.name }),
      ...(dirtyFields.timezone && { timezone: values.timezone }),
    };
    try {
      const saved = await mutateAsync(changes);
      reset({ name: saved.name, timezone: saved.timezone });
      toast.success(t('save.saved'));
    } catch {
      toast.error(t('save.failed'));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)}>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="profile-name">{t('details.name')}</FieldLabel>
          <Input
            id="profile-name"
            autoComplete="name"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'profile-name-error' : undefined}
            readOnly={isPending}
            {...register('name')}
          />
          {errors.name && <FormFieldError id="profile-name-error" message={errors.name.message} />}
        </Field>
        <Field>
          <FieldLabel>{t('details.email')}</FieldLabel>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{user.email}</span>
            <Link
              to="/me/security"
              className="shrink-0 rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t('details.changeEmail')}
            </Link>
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="profile-timezone">{t('details.timezone')}</FieldLabel>
          <Controller
            control={control}
            name="timezone"
            render={({ field }) => (
              <TimezonePicker
                id="profile-timezone"
                value={field.value}
                onChange={(timezone) => field.onChange(timezone)}
              />
            )}
          />
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setValue('timezone', browserTimezone(), { shouldDirty: true, shouldValidate: true })
              }
            >
              {t('details.timezoneAuto')}
            </Button>
          </div>
        </Field>
      </FieldGroup>
      <StickyActionBar
        open={isDirty}
        className="md:bottom-4 md:left-1/2 md:right-auto md:w-[min(42rem,calc(100%-2rem))] md:-translate-x-1/2 md:rounded-xl md:border"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">{t('save.unsaved')}</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={isPending} onClick={() => reset()}>
              {t('save.cancel')}
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
              {t('save.submit')}
            </Button>
          </div>
        </div>
      </StickyActionBar>
      <AlertDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => !open && blocker.state === 'blocked' && blocker.reset()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('leave.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('leave.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.state === 'blocked' && blocker.reset()}>
              {t('leave.stay')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => blocker.state === 'blocked' && blocker.proceed()}
            >
              {t('leave.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
