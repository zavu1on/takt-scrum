import { zodResolver } from '@hookform/resolvers/zod';
import {
  PROJECT_ROLES,
  SCRUM_ROLES,
  type MemberResponse,
  type ProjectMemberResponse,
} from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { ChevronsUpDown, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { membersQuery } from '@/entities/member';
import { NO_SCRUM_ROLE, projectMemberCandidates } from '@/entities/project';
import { UserAvatar } from '@/entities/user';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/shared/ui/command';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Skeleton } from '@/shared/ui/skeleton';
import { useAddProjectMember } from '../api/use-add-project-member';
import {
  addProjectMemberFormSchema,
  type AddProjectMemberFormValues,
} from '../model/add-project-member-form';

interface AddProjectMemberDialogProps {
  organizationId: string;
  projectKey: string;
  /** Current members of the project. They are not offered again. */
  members: ProjectMemberResponse[];
}

function MemberOption({ member }: { member: MemberResponse }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <UserAvatar user={{ id: member.userId, ...member }} decorative className="size-6 shrink-0" />
      <span className="truncate">{member.name}</span>
      <span className="truncate text-muted-foreground">{member.email}</span>
    </span>
  );
}

function MemberPicker({
  id,
  candidates,
  value,
  onChange,
  invalid,
}: {
  id: string;
  candidates: MemberResponse[];
  value: string;
  onChange: (membershipId: string) => void;
  invalid: boolean;
}) {
  const { t } = useTranslation('projects');
  const [open, setOpen] = useState(false);
  const selected = candidates.find((candidate) => candidate.membershipId === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className="w-full justify-between font-normal"
        >
          {selected ? (
            <span className="truncate">{selected.name}</span>
          ) : (
            <span className="truncate text-muted-foreground">
              {t('members.add.memberPlaceholder')}
            </span>
          )}
          <ChevronsUpDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) gap-0 p-0">
        <Command>
          <CommandInput placeholder={t('members.add.memberSearch')} />
          <CommandList className="max-h-64">
            <CommandEmpty>{t('members.add.memberEmpty')}</CommandEmpty>
            <CommandGroup>
              {candidates.map((candidate) => (
                <CommandItem
                  key={candidate.membershipId}
                  value={`${candidate.name} ${candidate.email}`}
                  data-checked={candidate.membershipId === value}
                  onSelect={() => {
                    onChange(candidate.membershipId);
                    setOpen(false);
                  }}
                >
                  <MemberOption member={candidate} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function AddProjectMemberForm({
  organizationId,
  projectKey,
  members,
  onAdded,
  onCancel,
}: AddProjectMemberDialogProps & { onAdded: () => void; onCancel: () => void }) {
  const { t } = useTranslation('projects');
  const organizationMembers = useQuery(membersQuery(organizationId));
  const add = useAddProjectMember(organizationId, projectKey);
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AddProjectMemberFormValues>({
    resolver: zodResolver(addProjectMemberFormSchema),
    defaultValues: { membershipId: '', role: 'member', scrumRole: NO_SCRUM_ROLE },
  });
  const candidates = organizationMembers.data
    ? projectMemberCandidates(organizationMembers.data, members)
    : [];
  const isLoading = organizationMembers.isPending;
  const isEmpty = !isLoading && !organizationMembers.isError && candidates.length === 0;

  async function onSubmit(values: AddProjectMemberFormValues) {
    try {
      await add.mutateAsync({
        membershipId: values.membershipId,
        role: values.role,
        scrumRole: values.scrumRole === NO_SCRUM_ROLE ? null : values.scrumRole,
      });
      onAdded();
    } catch (error) {
      const status = error instanceof ApiRequestError ? error.status : undefined;
      if (status === 404) {
        setError('membershipId', { message: 'projects:members.add.notFound' });
      } else if (status === 409) {
        setError('membershipId', { message: 'projects:members.add.alreadyMember' });
      } else {
        toast.error(t('members.add.failed'));
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        {isEmpty ? (
          <p className="text-sm text-muted-foreground">{t('members.add.allInProject')}</p>
        ) : (
          <Field data-invalid={!!errors.membershipId}>
            <FieldLabel htmlFor="add-project-member-user">{t('members.add.member')}</FieldLabel>
            {isLoading ? (
              <Skeleton aria-busy="true" className="h-9 w-full" />
            ) : (
              <Controller
                control={control}
                name="membershipId"
                render={({ field }) => (
                  <MemberPicker
                    id="add-project-member-user"
                    candidates={candidates}
                    value={field.value}
                    onChange={field.onChange}
                    invalid={!!errors.membershipId}
                  />
                )}
              />
            )}
            {errors.membershipId && <FormFieldError message={errors.membershipId.message} />}
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="add-project-member-role">{t('members.add.role')}</FieldLabel>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="add-project-member-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROJECT_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {t(`members.roles.${role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-project-member-scrum-role">
            {t('members.add.scrumRole')}
          </FieldLabel>
          <Controller
            control={control}
            name="scrumRole"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="add-project-member-scrum-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SCRUM_ROLE}>{t('members.noScrumRole')}</SelectItem>
                  {SCRUM_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {t(`members.scrumRoles.${role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('members.add.cancel')}
        </Button>
        <Button type="submit" disabled={isEmpty || isLoading || add.isPending}>
          {add.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
          {t('members.add.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The «Добавить участника» button with its dialog. The organization members load only when the dialog opens.
 * After the member is added, the dialog closes and the list of project members is read again.
 */
export function AddProjectMemberDialog(props: AddProjectMemberDialogProps) {
  const { t } = useTranslation('projects');
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">{t('members.add.button')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120">
        <DialogHeader>
          <DialogTitle>{t('members.add.title')}</DialogTitle>
        </DialogHeader>
        <AddProjectMemberForm
          {...props}
          onAdded={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
