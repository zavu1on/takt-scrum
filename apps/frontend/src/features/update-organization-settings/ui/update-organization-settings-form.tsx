import { zodResolver } from '@hookform/resolvers/zod';
import type { OrganizationResponse, UpdateOrganizationRequest } from '@takt/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useBlocker, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { SlugField, slugAvailabilityQuery } from '@/entities/organization';
import { ApiRequestError } from '@/shared/api/http';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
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
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/shared/ui/input-group';
import { StickyActionBar } from '@/shared/ui/sticky-action-bar';
import { TimezonePicker } from '@/shared/ui/timezone-picker';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { useUpdateOrganizationSettings } from '../api/use-update-organization-settings';
import {
  organizationSettingsFormSchema,
  type OrganizationSettingsFormValues,
} from '../model/organization-settings-form';

/** The pause in typing before the address is checked. It matches the one of `SlugField`. */
const CHECK_DELAY_MS = 300;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

interface UpdateOrganizationSettingsFormProps {
  organization: OrganizationResponse;
  /** Members see the values and cannot change them. */
  readOnly: boolean;
}

function toFormValues(organization: OrganizationResponse): OrganizationSettingsFormValues {
  return {
    name: organization.name,
    slug: organization.slug,
    timezone: organization.timezone,
    workingDays: [...organization.workingDays].toSorted((a, b) => a - b),
    membersCanCreateProjects: organization.membersCanCreateProjects,
  };
}

/**
 * The form of the organization settings: name, address, time zone, working days and the project
 * flag. Owners and admins edit it, members see it read-only. After an address change the page
 * moves to the new address.
 */
export function UpdateOrganizationSettingsForm({
  organization,
  readOnly,
}: UpdateOrganizationSettingsFormProps) {
  const { t } = useTranslation('organizations');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const update = useUpdateOrganizationSettings(organization.id);
  const skipBlocker = useRef(false);
  const {
    register,
    control,
    watch,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isValid, dirtyFields },
  } = useForm<OrganizationSettingsFormValues>({
    resolver: zodResolver(organizationSettingsFormSchema),
    mode: 'onChange',
    defaultValues: toFormValues(organization),
  });

  const slug = watch('slug');
  const isSlugChanged = slug !== organization.slug;
  // The field and the form share one cached answer, so the save button follows what the field shows.
  const debouncedSlug = useDebouncedValue(slug, CHECK_DELAY_MS);
  const availability = useQuery({
    ...slugAvailabilityQuery(debouncedSlug, organization.id),
    enabled: !readOnly && isSlugChanged && debouncedSlug === slug && isValid,
    staleTime: 30_000,
  });
  const isSlugBlocked =
    isSlugChanged &&
    isValid &&
    (debouncedSlug !== slug || !availability.data || availability.data.available === false);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !skipBlocker.current && isDirty && currentLocation.pathname !== nextLocation.pathname,
  );

  // The browser asks by itself when the tab is closed or reloaded.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  async function markSlugTaken(takenSlug: string) {
    const query = slugAvailabilityQuery(takenSlug, organization.id);
    const fresh = await queryClient.fetchQuery({ ...query, staleTime: 0 }).catch(() => null);
    queryClient.setQueryData(query.queryKey, {
      slug: takenSlug,
      available: false,
      suggestion: fresh && !fresh.available ? fresh.suggestion : null,
    });
  }

  async function onSubmit(values: OrganizationSettingsFormValues) {
    const changes: UpdateOrganizationRequest = {
      ...(dirtyFields.name && { name: values.name.trim() }),
      ...(dirtyFields.slug && { slug: values.slug }),
      ...(dirtyFields.timezone && { timezone: values.timezone }),
      ...(dirtyFields.workingDays && { workingDays: values.workingDays }),
      ...(dirtyFields.membersCanCreateProjects && {
        membersCanCreateProjects: values.membersCanCreateProjects,
      }),
    };
    try {
      const saved = await update.mutateAsync(changes);
      toast.success(t('settings.general.saved'));
      if (saved.slug !== organization.slug) {
        skipBlocker.current = true;
        await navigate(`/o/${saved.slug}/settings/general`, { replace: true });
        skipBlocker.current = false;
      } else {
        reset(toFormValues(saved));
      }
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      if (code === 'SLUG_TAKEN') await markSlugTaken(values.slug);
      else
        toast.error(
          t(code === 'FORBIDDEN_ROLE' ? 'settings.general.forbidden' : 'settings.general.failed'),
        );
    }
  }

  const disabled = readOnly || update.isPending;

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)}>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="organization-settings-name">{t('settings.general.name')}</FieldLabel>
          <Input
            id="organization-settings-name"
            autoComplete="organization"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'organization-settings-name-error' : undefined}
            readOnly={readOnly || update.isPending}
            {...register('name')}
          />
          {errors.name && (
            <FormFieldError id="organization-settings-name-error" message={errors.name.message} />
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="organization-settings-slug">{t('slug.label')}</FieldLabel>
          {readOnly ? (
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>{t('slug.prefix')}</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput id="organization-settings-slug" value={slug} readOnly />
            </InputGroup>
          ) : (
            <Controller
              control={control}
              name="slug"
              render={({ field }) => (
                <SlugField
                  id="organization-settings-slug"
                  name={field.name}
                  value={field.value}
                  organizationId={organization.id}
                  readOnly={update.isPending}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                />
              )}
            />
          )}
          {isSlugChanged && (
            <Alert>
              <TriangleAlert />
              <AlertDescription>{t('settings.general.slugWarning', { slug })}</AlertDescription>
            </Alert>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="organization-settings-timezone">
            {t('settings.general.timezone')}
          </FieldLabel>
          <Controller
            control={control}
            name="timezone"
            render={({ field }) => (
              <TimezonePicker
                id="organization-settings-timezone"
                value={field.value}
                disabled={disabled}
                onChange={(timezone) => field.onChange(timezone)}
              />
            )}
          />
        </Field>
        <Field data-invalid={!!errors.workingDays}>
          <FieldLabel id="organization-settings-days-label">
            {t('settings.general.workingDays')}
          </FieldLabel>
          <Controller
            control={control}
            name="workingDays"
            render={({ field }) => (
              <ToggleGroup
                type="multiple"
                variant="outline"
                spacing={1}
                aria-labelledby="organization-settings-days-label"
                disabled={disabled}
                value={field.value.map(String)}
                onValueChange={(days) => field.onChange(days.map(Number).toSorted((a, b) => a - b))}
                className="flex-wrap"
              >
                {WEEKDAYS.map((day) => (
                  <ToggleGroupItem key={day} value={String(day)}>
                    {t(`settings.general.days.${day}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          />
          {errors.workingDays && <FormFieldError message={errors.workingDays.message} />}
        </Field>
        <Field orientation="horizontal">
          <Controller
            control={control}
            name="membersCanCreateProjects"
            render={({ field }) => (
              <Checkbox
                id="organization-settings-projects"
                checked={field.value}
                disabled={disabled}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <FieldLabel htmlFor="organization-settings-projects">
            {t('settings.general.membersCanCreateProjects')}
          </FieldLabel>
        </Field>
      </FieldGroup>
      {!readOnly && (
        <StickyActionBar
          open={isDirty}
          className="md:bottom-4 md:left-1/2 md:right-auto md:w-[min(42rem,calc(100%-2rem))] md:-translate-x-1/2 md:rounded-xl md:border"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">{t('settings.general.unsaved')}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={update.isPending}
                onClick={() => reset()}
              >
                {t('settings.general.cancel')}
              </Button>
              <Button type="submit" disabled={!isValid || isSlugBlocked || update.isPending}>
                {update.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
                {t('settings.general.submit')}
              </Button>
            </div>
          </div>
        </StickyActionBar>
      )}
      <AlertDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => !open && blocker.state === 'blocked' && blocker.reset()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.general.leave.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.general.leave.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.state === 'blocked' && blocker.reset()}>
              {t('settings.general.leave.stay')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => blocker.state === 'blocked' && blocker.proceed()}
            >
              {t('settings.general.leave.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
