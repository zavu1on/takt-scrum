import type { CompleteSprintRequest } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FieldLabel } from '@/shared/ui/field';
import { RadioGroup, RadioGroupItem } from '@/shared/ui/radio-group';

export type Destination = CompleteSprintRequest['openIssuesTo'];

interface DestinationChoiceProps {
  value: Destination;
  onChange: (value: Destination) => void;
  /** The text of the option of the next sprint. It names the sprint and its dates. */
  nextSprintLabel: string;
}

/** Where the open issues go: the backlog or the next sprint. */
export function DestinationChoice({ value, onChange, nextSprintLabel }: DestinationChoiceProps) {
  const { t } = useTranslation('sprints');
  const id = useId();
  const options: { value: Destination; label: string }[] = [
    { value: 'backlog', label: t('complete.toBacklog') },
    { value: 'next_sprint', label: nextSprintLabel },
  ];
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="font-medium">
        {t('complete.moveTo')}
      </h3>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => onChange(next as Destination)}
      >
        {options.map((option) => (
          <Field key={option.value} orientation="horizontal">
            <RadioGroupItem id={`${id}-${option.value}`} value={option.value} />
            <FieldLabel
              htmlFor={`${id}-${option.value}`}
              className="min-w-0 font-normal wrap-anywhere"
            >
              {option.label}
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </div>
  );
}
