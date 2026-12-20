import { zodResolver } from '@hookform/resolvers/zod';
import { SPRINT_LENGTHS, projectKeyFromName, type ProjectResponse } from '@takt/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { organizationKeys } from '@/entities/organization';
import { projectKeyAvailabilityQuery } from '@/entities/project';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Textarea } from '@/shared/ui/textarea';
import { toast } from 'sonner';
import { useCreateProject } from '../api/use-create-project';
import {
  createProjectDefaultValues,
  createProjectFormSchema,
  type CreateProjectFormValues,
} from '../model/create-project-form';
import { ProjectKeyField } from './project-key-field';

const DESCRIPTION_COUNTER_FROM = 1800;
const DESCRIPTION_MAX = 2000;
const DAYS_IN_WEEK = 7;

interface CreateProjectFormProps {
  organizationId: string;
  onCreated: (project: ProjectResponse) => void;
  /** Called after the server refused to create the project because the right was taken away. */
  onForbidden?: () => void;
  /** The button before «Создать»: «Отмена» in the dialog, «Пропустить» in the wizard. */
  secondaryAction?: ReactNode;
}

/**
 * The fields of a new project. The key follows the name until the user edits it, and a key taken
 * by someone else meanwhile is shown in the key field.
 */
export function CreateProjectForm({
  organizationId,
  onCreated,
  onForbidden,
  secondaryAction,
}: CreateProjectFormProps) {
  const { t } = useTranslation('projects');
  const queryClient = useQueryClient();
  const create = useCreateProject(organizationId);
  const [isKeyEdited, setKeyEdited] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CreateProjectFormValues>({
    resolver: zodResolver(createProjectFormSchema),
    defaultValues: createProjectDefaultValues,
  });
  const descriptionLength = watch('description').length;

  async function markKeyTaken(key: string) {
    // The server suggests a free key, and the field shows the answer as «Ключ занят».
    const query = projectKeyAvailabilityQuery(organizationId, key);
    const fresh = await queryClient.fetchQuery({ ...query, staleTime: 0 }).catch(() => null);
    queryClient.setQueryData(query.queryKey, {
      key,
      available: false,
      suggestion: fresh && !fresh.available ? fresh.suggestion : null,
    });
  }

  async function onSubmit(values: CreateProjectFormValues) {
    setServerError(null);
    const description = values.description.trim();
    try {
      onCreated(
        await create.mutateAsync({
          name: values.name.trim(),
          key: values.key,
          ...(description ? { description } : {}),
          defaultSprintDays: values.defaultSprintDays as (typeof SPRINT_LENGTHS)[number],
        }),
      );
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      if (code === 'PROJECT_KEY_TAKEN') {
        await markKeyTaken(values.key);
      } else if (code === 'PROJECT_CREATION_FORBIDDEN') {
        toast.error(t('create.forbidden'));
        // The flag of the organization could have been switched off, so the cached one is stale.
        void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organizationId) });
        onForbidden?.();
      } else {
        setServerError(t('create.failed'));
      }
    }
  }

  const nameField = register('name');
  const descriptionId = 'project-description';

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="project-name">{t('create.name')}</FieldLabel>
          <Input
            id="project-name"
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'project-name-error' : undefined}
            {...nameField}
            onChange={(event) => {
              void nameField.onChange(event);
              if (!isKeyEdited) {
                const name = event.target.value.trim();
                setValue('key', name ? projectKeyFromName(name) : '', { shouldValidate: false });
              }
            }}
          />
          {errors.name && <FormFieldError id="project-name-error" message={errors.name.message} />}
        </Field>
        <Field>
          <FieldLabel htmlFor="project-key">{t('key.label')}</FieldLabel>
          <Controller
            control={control}
            name="key"
            render={({ field }) => (
              <ProjectKeyField
                id="project-key"
                organizationId={organizationId}
                name={field.name}
                value={field.value}
                onBlur={field.onBlur}
                onChange={(value) => {
                  setKeyEdited(true);
                  field.onChange(value);
                }}
              />
            )}
          />
          <FieldDescription>{t('key.hint')}</FieldDescription>
        </Field>
        <Field data-invalid={!!errors.description}>
          <FieldLabel htmlFor={descriptionId}>{t('create.description')}</FieldLabel>
          <Textarea
            id={descriptionId}
            rows={3}
            aria-invalid={!!errors.description}
            {...register('description')}
          />
          {descriptionLength >= DESCRIPTION_COUNTER_FROM && (
            <p className="text-right text-xs text-muted-foreground">
              {descriptionLength} / {DESCRIPTION_MAX}
            </p>
          )}
          {errors.description && <FormFieldError message={errors.description.message} />}
        </Field>
        <Field>
          <FieldLabel htmlFor="project-sprint-length">{t('create.sprintLength')}</FieldLabel>
          <Controller
            control={control}
            name="defaultSprintDays"
            render={({ field }) => (
              <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                <SelectTrigger id="project-sprint-length" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SPRINT_LENGTHS.map((days) => (
                    <SelectItem key={days} value={String(days)}>
                      {t('create.sprintOption', { count: days / DAYS_IN_WEEK })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        {serverError && <FieldError role="alert">{serverError}</FieldError>}
        <div className="flex justify-end gap-2">
          {secondaryAction}
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            {t('create.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
