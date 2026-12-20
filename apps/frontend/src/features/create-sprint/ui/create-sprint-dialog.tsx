import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { sprintDefaultsQuery } from '@/entities/sprint';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { Skeleton } from '@/shared/ui/skeleton';
import { useCreateSprintMutation } from '../api/use-create-sprint-mutation';
import { createSprintFormSchema, type CreateSprintFormValues } from '../model/create-sprint-form';

interface CreateSprintDialogProps {
  organizationId: string;
  projectKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The «Новый спринт» dialog. It starts with the number and the dates that the server suggests. */
export function CreateSprintDialog({
  organizationId,
  projectKey,
  open,
  onOpenChange,
}: CreateSprintDialogProps) {
  const { t } = useTranslation('sprints');
  const defaults = useQuery({ ...sprintDefaultsQuery(organizationId, projectKey), enabled: open });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120">
        <DialogHeader>
          <DialogTitle>{t('create.title')}</DialogTitle>
        </DialogHeader>
        {defaults.isError ? (
          <div className="flex flex-col gap-3">
            <Alert variant="destructive">{t('create.defaultsFailed')}</Alert>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('create.cancel')}
              </Button>
              <Button type="button" onClick={() => void defaults.refetch()}>
                {t('create.retry')}
              </Button>
            </div>
          </div>
        ) : defaults.data ? (
          <CreateSprintForm
            organizationId={organizationId}
            projectKey={projectKey}
            initialValues={{
              name: t('defaultName', { number: defaults.data.number }),
              startDate: defaults.data.startDate,
              endDate: defaults.data.endDate,
            }}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <DefaultsSkeleton onCancel={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DefaultsSkeleton({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation('sprints');
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('create.cancel')}
        </Button>
        <Button type="submit" disabled>
          {t('create.submit')}
        </Button>
      </div>
    </div>
  );
}

interface CreateSprintFormProps {
  organizationId: string;
  projectKey: string;
  initialValues: CreateSprintFormValues;
  onClose: () => void;
}

function CreateSprintForm({
  organizationId,
  projectKey,
  initialValues,
  onClose,
}: CreateSprintFormProps) {
  const { t } = useTranslation('sprints');
  const create = useCreateSprintMutation(organizationId, projectKey);
  const [failed, setFailed] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateSprintFormValues>({
    resolver: zodResolver(createSprintFormSchema),
    defaultValues: initialValues,
  });

  async function onSubmit(values: CreateSprintFormValues) {
    setFailed(false);
    try {
      await create.mutateAsync({ ...values, name: values.name.trim() });
      onClose();
    } catch {
      setFailed(true);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="sprint-name">{t('create.name')}</FieldLabel>
          <Input
            id="sprint-name"
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'sprint-name-error' : undefined}
            {...register('name')}
          />
          {errors.name && <FormFieldError id="sprint-name-error" message={errors.name.message} />}
        </Field>
        <Field data-invalid={!!errors.startDate}>
          <FieldLabel htmlFor="sprint-start">{t('create.startDate')}</FieldLabel>
          <Input
            id="sprint-start"
            type="date"
            aria-invalid={!!errors.startDate}
            aria-describedby={errors.startDate ? 'sprint-start-error' : undefined}
            {...register('startDate')}
          />
          {errors.startDate && (
            <FormFieldError id="sprint-start-error" message={errors.startDate.message} />
          )}
        </Field>
        <Field data-invalid={!!errors.endDate}>
          <FieldLabel htmlFor="sprint-end">{t('create.endDate')}</FieldLabel>
          <Input
            id="sprint-end"
            type="date"
            aria-invalid={!!errors.endDate}
            aria-describedby={errors.endDate ? 'sprint-end-error' : undefined}
            {...register('endDate')}
          />
          {errors.endDate && (
            <FormFieldError id="sprint-end-error" message={errors.endDate.message} />
          )}
        </Field>
        {failed && <Alert variant="destructive">{t('create.failed')}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('create.cancel')}
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            {t('create.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
