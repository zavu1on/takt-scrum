import { projectKeySchema } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ChangeEvent, ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { projectKeyAvailabilityQuery } from '@/entities/project';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { Button } from '@/shared/ui/button';
import { FieldError } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';

/** The pause in typing before the key is checked. */
const CHECK_DELAY_MS = 300;
const AVAILABILITY_STALE_MS = 30_000;

interface ProjectKeyFieldProps extends Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> {
  organizationId: string;
  value: string;
  onChange: (value: string) => void;
}

/**
 * The project key input. It turns the typed text into capitals, checks the key after a pause in
 * typing and shows «Проверяем…», «Ключ свободен», «Ключ занят» with a suggestion, or the format error.
 */
export function ProjectKeyField({
  organizationId,
  value,
  onChange,
  id,
  ...props
}: ProjectKeyFieldProps) {
  const { t } = useTranslation('projects');
  const debounced = useDebouncedValue(value, CHECK_DELAY_MS);
  const isFormatValid = projectKeySchema.safeParse(value).success;
  const isSettled = debounced === value;
  const { data, isPending } = useQuery({
    ...projectKeyAvailabilityQuery(organizationId, debounced),
    enabled: projectKeySchema.safeParse(debounced).success,
    staleTime: AVAILABILITY_STALE_MS,
  });

  const hasFormatError = value !== '' && !isFormatValid;
  const isChecking = isFormatValid && (!isSettled || isPending);
  const status = isFormatValid && isSettled ? data : undefined;
  const statusId = id ? `${id}-status` : undefined;

  return (
    <div className="flex flex-col gap-2">
      <Input
        id={id}
        value={value}
        autoComplete="off"
        spellCheck={false}
        maxLength={6}
        className="font-mono uppercase"
        aria-invalid={hasFormatError || status?.available === false}
        aria-describedby={statusId}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          onChange(event.target.value.toUpperCase())
        }
        {...props}
      />
      <div id={statusId} aria-live="polite" className="text-sm">
        {hasFormatError && <FieldError>{t('key.format')}</FieldError>}
        {isChecking && <p className="text-muted-foreground">{t('key.checking')}</p>}
        {status?.available && <p className="text-muted-foreground">{t('key.free')}</p>}
        {status && !status.available && (
          <div className="flex flex-wrap items-center gap-x-2 text-destructive">
            <span>{t('key.taken', { key: status.key })}</span>
            {status.suggestion && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => onChange(status.suggestion ?? '')}
              >
                {t('key.useSuggestion', { suggestion: status.suggestion })}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
