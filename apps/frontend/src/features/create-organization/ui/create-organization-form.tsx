import { zodResolver } from '@hookform/resolvers/zod';
import { slugify, type OrganizationResponse } from '@takt/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { SlugField, slugAvailabilityQuery } from '@/entities/organization';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { useCreateOrganization } from '../api/use-create-organization';
import {
  createOrganizationFormSchema,
  type CreateOrganizationFormValues,
} from '../model/create-organization-form';

interface CreateOrganizationFormProps {
  onCreated: (organization: OrganizationResponse) => void;
}

/** The name and address of a new organization. The address follows the name until the user edits it. */
export function CreateOrganizationForm({ onCreated }: CreateOrganizationFormProps) {
  const { t } = useTranslation('organizations');
  const queryClient = useQueryClient();
  const create = useCreateOrganization();
  const [isSlugEdited, setSlugEdited] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<CreateOrganizationFormValues>({
    resolver: zodResolver(createOrganizationFormSchema),
    defaultValues: { name: '', slug: '' },
  });

  async function markSlugTaken(slug: string) {
    // The server suggests a free address, and the field shows the answer as «Адрес занят».
    const query = slugAvailabilityQuery(slug);
    const fresh = await queryClient.fetchQuery({ ...query, staleTime: 0 }).catch(() => null);
    queryClient.setQueryData(query.queryKey, {
      slug,
      available: false,
      suggestion: fresh && !fresh.available ? fresh.suggestion : null,
    });
  }

  async function onSubmit(values: CreateOrganizationFormValues) {
    setServerError(null);
    try {
      onCreated(await create.mutateAsync({ name: values.name.trim(), slug: values.slug }));
    } catch (error) {
      if (error instanceof ApiRequestError && error.apiError.code === 'SLUG_TAKEN') {
        await markSlugTaken(values.slug);
      } else {
        setServerError(t('create.failed'));
      }
    }
  }

  const nameField = register('name');

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="organization-name">{t('create.name')}</FieldLabel>
          <Input
            id="organization-name"
            autoComplete="organization"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'organization-name-error' : undefined}
            {...nameField}
            onChange={(event) => {
              void nameField.onChange(event);
              if (!isSlugEdited) {
                const name = event.target.value.trim();
                setValue('slug', name ? slugify(name) : '', { shouldValidate: false });
              }
            }}
          />
          {errors.name && (
            <FormFieldError id="organization-name-error" message={errors.name.message} />
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="organization-slug">{t('slug.label')}</FieldLabel>
          <Controller
            control={control}
            name="slug"
            render={({ field }) => (
              <SlugField
                id="organization-slug"
                name={field.name}
                value={field.value}
                onBlur={field.onBlur}
                onChange={(value) => {
                  setSlugEdited(true);
                  field.onChange(value);
                }}
              />
            )}
          />
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <Button type="submit" disabled={create.isPending}>
          {create.isPending && <Loader2 className="animate-spin" />}
          {t('create.submit')}
        </Button>
      </FieldGroup>
    </form>
  );
}
