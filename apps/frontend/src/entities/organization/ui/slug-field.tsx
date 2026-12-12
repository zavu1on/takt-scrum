import { slugSchema } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ChangeEvent, ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import { Button } from '@/shared/ui/button';
import { FieldError } from '@/shared/ui/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/shared/ui/input-group';
import { slugAvailabilityQuery } from '../api/organization-queries';

/** The pause in typing before the address is checked. */
const CHECK_DELAY_MS = 300;
const AVAILABILITY_STALE_MS = 30_000;

interface SlugFieldProps extends Omit<
  ComponentProps<typeof InputGroupInput>,
  'value' | 'onChange' | 'type'
> {
  value: string;
  onChange: (value: string) => void;
  /** The organization that keeps its own address, when the address is edited. */
  organizationId?: string;
}

/**
 * The address input with the `takt.app/o/` prefix. It checks the address after a pause in typing
 * and shows «Проверяем…», «Адрес свободен», «Адрес занят» with a suggestion, or the format error.
 */
export function SlugField({ value, onChange, organizationId, id, ...props }: SlugFieldProps) {
  const { t } = useTranslation('organizations');
  const debounced = useDebouncedValue(value, CHECK_DELAY_MS);
  const isFormatValid = slugSchema.safeParse(value).success;
  const isSettled = debounced === value;
  const { data, isPending } = useQuery({
    ...slugAvailabilityQuery(debounced, organizationId),
    enabled: slugSchema.safeParse(debounced).success,
    staleTime: AVAILABILITY_STALE_MS,
  });

  const hasFormatError = value !== '' && !isFormatValid;
  const isChecking = isFormatValid && (!isSettled || isPending);
  const status = isFormatValid && isSettled ? data : undefined;
  const statusId = id ? `${id}-status` : undefined;

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>{t('slug.prefix')}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          value={value}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={hasFormatError || status?.available === false}
          aria-describedby={statusId}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
          {...props}
        />
      </InputGroup>
      <div id={statusId} aria-live="polite" className="text-sm">
        {hasFormatError && <FieldError>{t('slug.format')}</FieldError>}
        {isChecking && <p className="text-muted-foreground">{t('slug.checking')}</p>}
        {status?.available && <p className="text-muted-foreground">{t('slug.free')}</p>}
        {status && !status.available && (
          <div className="flex flex-wrap items-center gap-x-2 text-destructive">
            <span>{t('slug.taken', { slug: status.slug })}</span>
            {status.suggestion && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => onChange(status.suggestion ?? '')}
              >
                {t('slug.useSuggestion', { suggestion: status.suggestion })}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
