import { zodResolver } from '@hookform/resolvers/zod';
import {
  alreadyInvitedDetailsSchema,
  emailSchema,
  parseInviteeEmails,
  type AssignableRole,
  type SentInvitationsResponse,
} from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Textarea } from '@/shared/ui/textarea';
import { useInviteMembers } from '../api/use-invite-members';
import {
  inviteMembersFormSchema,
  type InviteMembersFormValues,
} from '../model/invite-members-form';

const ROLES: readonly AssignableRole[] = ['member', 'admin'];

interface InviteMembersFormProps {
  organizationId: string;
  /** Called after the server accepted every address, with the created invitations. */
  onInvited: (invitations: SentInvitationsResponse) => void;
  /** Extra actions shown after the submit button, for example «Пропустить». */
  children?: ReactNode;
}

/** The field of addresses, the role and the submit button. It is used in the wizard and in the organization settings. */
export function InviteMembersForm({ organizationId, onInvited, children }: InviteMembersFormProps) {
  const { t } = useTranslation('invitations');
  const { t: tOrganizations } = useTranslation('organizations');
  const invite = useInviteMembers(organizationId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<InviteMembersFormValues>({
    resolver: zodResolver(inviteMembersFormSchema),
    defaultValues: { emails: '', role: 'member' },
  });

  async function onSubmit(values: InviteMembersFormValues) {
    setFormError(null);
    const emails = parseInviteeEmails(values.emails);
    const invalid = emails.filter((email) => !emailSchema.safeParse(email).success);
    if (invalid.length > 0) {
      setFormError(t('invite.invalidEmails', { emails: invalid.join(', ') }));
      return;
    }
    try {
      const created = await invite.mutateAsync({ emails, role: values.role });
      reset();
      onInvited(created);
    } catch (error) {
      setFormError(toErrorText(error));
    }
  }

  function toErrorText(error: unknown): string {
    if (error instanceof ApiRequestError) {
      const { code, details } = error.apiError;
      const listed = alreadyInvitedDetailsSchema.safeParse(details);
      if (listed.success && code === 'ALREADY_MEMBER') {
        return t('invite.alreadyMember', { emails: listed.data.emails.join(', ') });
      }
      if (listed.success && code === 'ALREADY_INVITED') {
        return t('invite.alreadyInvited', { emails: listed.data.emails.join(', ') });
      }
      if (code === 'EMAIL_NOT_VERIFIED') return t('invite.unverified');
    }
    return t('invite.failed');
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.emails}>
          <FieldLabel htmlFor="invite-emails">{t('invite.label')}</FieldLabel>
          <Textarea
            id="invite-emails"
            rows={3}
            placeholder={t('invite.placeholder')}
            aria-invalid={!!errors.emails}
            aria-describedby="invite-emails-hint"
            {...register('emails')}
          />
          <FieldDescription id="invite-emails-hint">{t('invite.hint')}</FieldDescription>
          {errors.emails && <FormFieldError message={errors.emails.message} />}
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-role">{t('invite.role')}</FieldLabel>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="invite-role" className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {tOrganizations(`roles.${role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        {formError && <FieldError role="alert">{formError}</FieldError>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {children}
          <Button type="submit" disabled={invite.isPending}>
            {invite.isPending && <Loader2 className="animate-spin" />}
            {t('invite.submit')}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
