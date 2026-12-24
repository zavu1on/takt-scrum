import { zodResolver } from '@hookform/resolvers/zod';
import type { SprintBacklogSection } from '@takt/contracts';
import { SPRINT_GOAL_MAX } from '@takt/contracts';
import { Loader2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@/shared/api/http';
import { sectionTotals } from '@/entities/issue';
import { isSprintOverloaded } from '@/entities/sprint';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';
import { useStartSprintMutation } from '../api/use-start-sprint-mutation';
import { startSprintFormSchema, type StartSprintFormValues } from '../model/start-sprint-form';

interface StartSprintDialogProps {
  organizationId: string;
  projectKey: string;
  section: SprintBacklogSection;
  /** The average velocity of the project, `null` while it has no finished sprint. */
  velocity: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The «Начать «<спринт>»» dialog: the goal, the dates and the totals of the sprint. */
export function StartSprintDialog({ open, onOpenChange, ...formProps }: StartSprintDialogProps) {
  const { t } = useTranslation('sprints');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120">
        <DialogHeader>
          <DialogTitle>
            {t('start.dialog.title', { name: formProps.section.sprint.name })}
          </DialogTitle>
        </DialogHeader>
        {/* Radix unmounts the content on close, so every opening starts with a fresh form. */}
        <StartSprintForm {...formProps} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type StartSprintFormProps = Omit<StartSprintDialogProps, 'open' | 'onOpenChange'> & {
  onClose: () => void;
};

function StartSprintForm({
  organizationId,
  projectKey,
  section,
  velocity,
  onClose,
}: StartSprintFormProps) {
  const { t } = useTranslation('sprints');
  const { sprint } = section;
  const totals = sectionTotals(section.issues);
  const overloaded = isSprintOverloaded(totals.storyPoints, velocity);
  const start = useStartSprintMutation(organizationId, projectKey, sprint.id);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StartSprintFormValues>({
    resolver: zodResolver(startSprintFormSchema),
    defaultValues: { goal: '', startDate: sprint.startDate, endDate: sprint.endDate },
  });

  async function onSubmit(values: StartSprintFormValues) {
    setFailure(null);
    try {
      await start.mutateAsync({ ...values, goal: values.goal.trim() });
      onClose();
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      if (code === 'ACTIVE_SPRINT_EXISTS') setFailure(t('start.blocked.activeSprintExists'));
      else if (code === 'SPRINT_HAS_NO_ISSUES') setFailure(t('start.blocked.noIssues'));
      else setFailure(t('start.failed'));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <p className="text-sm text-muted-foreground">
          {t('start.dialog.summary', { count: totals.count, points: totals.storyPoints })}
        </p>
        {overloaded && (
          <Alert role="status">
            <TriangleAlert aria-hidden />
            <AlertDescription>{t('section.overload')}</AlertDescription>
          </Alert>
        )}
        <Field data-invalid={!!errors.goal}>
          <FieldLabel htmlFor="start-sprint-goal">{t('start.dialog.goal')}</FieldLabel>
          <Textarea
            id="start-sprint-goal"
            maxLength={SPRINT_GOAL_MAX}
            aria-invalid={!!errors.goal}
            aria-describedby={errors.goal ? 'start-sprint-goal-error' : undefined}
            {...register('goal')}
          />
          {errors.goal && (
            <FormFieldError id="start-sprint-goal-error" message={errors.goal.message} />
          )}
        </Field>
        <Field data-invalid={!!errors.startDate}>
          <FieldLabel htmlFor="start-sprint-start">{t('create.startDate')}</FieldLabel>
          <Input
            id="start-sprint-start"
            type="date"
            aria-invalid={!!errors.startDate}
            aria-describedby={errors.startDate ? 'start-sprint-start-error' : undefined}
            {...register('startDate')}
          />
          {errors.startDate && (
            <FormFieldError id="start-sprint-start-error" message={errors.startDate.message} />
          )}
        </Field>
        <Field data-invalid={!!errors.endDate}>
          <FieldLabel htmlFor="start-sprint-end">{t('create.endDate')}</FieldLabel>
          <Input
            id="start-sprint-end"
            type="date"
            aria-invalid={!!errors.endDate}
            aria-describedby={errors.endDate ? 'start-sprint-end-error' : undefined}
            {...register('endDate')}
          />
          {errors.endDate && (
            <FormFieldError id="start-sprint-end-error" message={errors.endDate.message} />
          )}
        </Field>
        {failure && <Alert variant="destructive">{failure}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('create.cancel')}
          </Button>
          <Button type="submit" disabled={start.isPending}>
            {start.isPending && <Loader2 className="animate-spin" />}
            {t('start.dialog.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
