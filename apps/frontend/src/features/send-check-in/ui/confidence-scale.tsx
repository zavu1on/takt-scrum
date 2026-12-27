import { CHECK_IN_CONFIDENCE_LEVELS } from '@takt/contracts';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { CONFIDENCE_EMOJI } from '@/entities/check-in';
import { Field, FieldLegend, FieldSet } from '@/shared/ui/field';
import { FormFieldError } from '@/shared/ui/form-field-error';
import { RadioGroup, RadioGroupItem } from '@/shared/ui/radio-group';

interface ConfidenceScaleProps {
  /** The chosen level as a string, or an empty string while nothing is chosen. */
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error: string | undefined;
  /** Given to the first option, so that the form can focus the scale on an error. */
  ref: Ref<HTMLButtonElement>;
}

/** The five options of the confidence in the sprint, each with its emoji and number. */
export function ConfidenceScale({ value, onChange, onBlur, error, ref }: ConfidenceScaleProps) {
  const { t } = useTranslation('checkIns');
  const id = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldSet className="gap-2">
        <FieldLegend variant="label" id={`${id}-label`}>
          {t('confidence.label')}
        </FieldLegend>
        <RadioGroup
          value={value}
          onValueChange={onChange}
          onBlur={onBlur}
          aria-labelledby={`${id}-label`}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="grid-cols-5"
        >
          {CHECK_IN_CONFIDENCE_LEVELS.map((level, index) => (
            <label
              key={level}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border py-2 text-foreground has-data-checked:border-primary has-data-checked:bg-primary/10"
            >
              <span aria-hidden className="text-2xl leading-none">
                {CONFIDENCE_EMOJI[level]}
              </span>
              <span aria-hidden className="text-sm">
                {level}
              </span>
              <RadioGroupItem
                ref={index === 0 ? ref : undefined}
                value={String(level)}
                aria-label={t('confidence.value', { value: level })}
              />
            </label>
          ))}
        </RadioGroup>
      </FieldSet>
      {error && <FormFieldError id={`${id}-error`} message={error} />}
    </Field>
  );
}
