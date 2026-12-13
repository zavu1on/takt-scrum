import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@takt/contracts';
import type { ParseKeys } from 'i18next';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from './field';

// Limits that the validation messages may mention. Unused ones are ignored by i18next.
const LIMITS = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH, nameMax: NAME_MAX_LENGTH };

interface FormFieldErrorProps extends Omit<ComponentProps<typeof FieldError>, 'children'> {
  /** The message of a form schema. It is an i18n key such as `errors:validation.email`. */
  message: string | undefined;
}

/** Shows the error of a form field. Form schemas keep i18n keys as messages, and this translates them. */
export function FormFieldError({ message, ...props }: FormFieldErrorProps) {
  const { t } = useTranslation();
  return <FieldError {...props}>{message ? t(message as ParseKeys, LIMITS) : null}</FieldError>;
}
