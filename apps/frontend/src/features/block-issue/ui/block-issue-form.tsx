import { zodResolver } from '@hookform/resolvers/zod';
import { BLOCK_REASON_MAX, type IssueBlocker } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { backlogQuery } from '@/entities/issue';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Field, FieldLabel } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Textarea } from '@/shared/ui/textarea';
import { useBlockIssueMutation } from '../api/use-block-issue-mutation';
import { blockIssueFormSchema, type BlockIssueFormValues } from '../model/block-issue-form';

interface BlockIssueFormProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. The issue itself is not offered as a blocker. */
  issueKey: string;
  /** The current blocker when the form edits it, `null` for a new one. */
  blocker: IssueBlocker | null;
  /** Called after the server saved the blocker. */
  onSaved: () => void;
  onCancel: () => void;
}

function keywordFilter(_value: string, search: string, keywords: string[] = []) {
  return keywords.join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0;
}

/**
 * The form of a blocker: the required «Причина» and the optional «Блокирующая задача» from the
 * cached backlog. It waits for the answer of the server and shows an error without closing.
 */
export function BlockIssueForm({
  organizationId,
  projectKey,
  issueKey,
  blocker,
  onSaved,
  onCancel,
}: BlockIssueFormProps) {
  const { t } = useTranslation('issue');
  const block = useBlockIssueMutation(organizationId, projectKey, issueKey);
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const [listOpen, setListOpen] = useState(false);
  const candidates = (data?.sections ?? [])
    .flatMap((section) => section.issues)
    .filter((issue) => issue.key.toLowerCase() !== issueKey.toLowerCase());
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { isValid, errors },
  } = useForm<BlockIssueFormValues>({
    resolver: zodResolver(blockIssueFormSchema),
    mode: 'onChange',
    defaultValues: {
      reason: blocker?.reason ?? '',
      blockingIssueId: blocker?.blockingIssue?.id ?? null,
    },
  });
  const length = watch('reason').length;

  const submit = handleSubmit((values) => {
    if (block.isPending) return;
    block.mutate(
      { reason: values.reason.trim(), blockingIssueId: values.blockingIssueId },
      { onSuccess: onSaved },
    );
  });

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  }

  const error = block.error;
  const errorKey =
    error instanceof ApiRequestError && error.apiError.code === 'BLOCKING_ISSUE_NOT_FOUND'
      ? 'blocker.blockingIssueNotFound'
      : 'blocker.saveFailed';

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onKeyDown={handleKeyDown}
      onSubmit={(event) => {
        event.stopPropagation();
        void submit(event);
      }}
    >
      <Field>
        <FieldLabel htmlFor="block-issue-reason">{t('blocker.reason')}</FieldLabel>
        <Textarea
          id="block-issue-reason"
          autoFocus
          maxLength={BLOCK_REASON_MAX}
          aria-invalid={errors.reason ? true : undefined}
          {...register('reason')}
        />
        <p className="text-right text-xs text-muted-foreground">
          {t('blocker.counter', { length, max: BLOCK_REASON_MAX })}
        </p>
        <FormFieldError message={errors.reason?.message} />
      </Field>
      <Controller
        control={control}
        name="blockingIssueId"
        render={({ field }) => {
          const chosen = candidates.find((issue) => issue.id === field.value);
          // The chosen issue may have left the cache list: the saved blocker still names it.
          const text = chosen
            ? `${chosen.key} ${chosen.title}`
            : blocker?.blockingIssue && blocker.blockingIssue.id === field.value
              ? `${blocker.blockingIssue.key} ${blocker.blockingIssue.title}`
              : t('blocker.noBlockingIssue');
          const choose = (id: string | null) => {
            field.onChange(id);
            setListOpen(false);
          };
          return (
            <Field>
              <FieldLabel>{t('blocker.blockingIssue')}</FieldLabel>
              <Popover open={listOpen} onOpenChange={setListOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-label={t('picker.trigger', {
                      field: t('blocker.blockingIssue'),
                      value: text,
                    })}
                    aria-expanded={listOpen}
                    className="w-full justify-between font-normal"
                  >
                    <span className="min-w-0 truncate">{text}</span>
                    <ChevronDown aria-hidden className="text-muted-foreground" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-(--radix-popover-trigger-width) gap-0 p-0"
                >
                  <Command filter={keywordFilter} label={t('blocker.search')}>
                    <CommandInput />
                    <CommandList>
                      <CommandEmpty>{t('blocker.empty')}</CommandEmpty>
                      <CommandItem
                        value="none"
                        keywords={[t('blocker.noBlockingIssue')]}
                        onSelect={() => choose(null)}
                      >
                        {t('blocker.noBlockingIssue')}
                        {field.value === null && <Check aria-hidden className="ml-auto" />}
                      </CommandItem>
                      {candidates.map((issue) => (
                        <CommandItem
                          key={issue.id}
                          value={issue.id}
                          keywords={[issue.key, issue.title]}
                          onSelect={() => choose(issue.id)}
                        >
                          <span className="min-w-0 truncate">{`${issue.key} ${issue.title}`}</span>
                          {field.value === issue.id && <Check aria-hidden className="ml-auto" />}
                        </CommandItem>
                      ))}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </Field>
          );
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(errorKey)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('edit.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={!isValid || block.isPending}>
          {block.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('edit.save')}
        </Button>
      </div>
    </form>
  );
}
