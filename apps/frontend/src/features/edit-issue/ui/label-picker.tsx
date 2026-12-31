import type { Label } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LabelChip, projectLabelsQuery } from '@/entities/label';
import { useCreateLabelMutation } from '../api/use-create-label-mutation';
import { labelCreationOffer } from '../model/label-creation-offer';
import { Picker, PickerItem } from './picker';

interface LabelPickerProps {
  organizationId: string;
  projectKey: string;
  /** The labels of the issue. */
  value: Label[];
  /** Called with the whole list of labels after a mark is set or cleared. */
  onChange: (labels: Label[]) => void;
  /** The letter that opens the list. */
  hotkey?: string;
}

/**
 * The list of labels of the project with marks, a search and the «Создать метку» item for a name
 * that no label has. A mark is saved at once, and the list stays open for the next one.
 */
export function LabelPicker({
  organizationId,
  projectKey,
  value,
  onChange,
  hotkey,
}: LabelPickerProps) {
  const { t } = useTranslation('issue');
  const [query, setQuery] = useState('');
  const { data: labels = [] } = useQuery(projectLabelsQuery(organizationId, projectKey));
  const create = useCreateLabelMutation(organizationId, projectKey);
  const offer = labelCreationOffer(query, labels);
  const names = value.map((label) => label.name).join(', ');

  function createLabel(name: string) {
    create.mutate(name, {
      onSuccess: (label) => {
        setQuery('');
        if (!value.some(({ id }) => id === label.id)) onChange([...value, label]);
      },
      onError: () => toast.error(t('save.failed')),
    });
  }

  return (
    <Picker
      field={t('fields.labels')}
      hotkey={hotkey}
      valueText={names || t('empty.labels')}
      searchLabel={t('labels.search')}
      emptyText={offer ? undefined : t('labels.empty')}
      query={query}
      onQueryChange={setQuery}
      indicator={<Plus aria-hidden className="text-muted-foreground" />}
      items={() => (
        <>
          {labels.map((label) => {
            const selected = value.some(({ id }) => id === label.id);
            return (
              <PickerItem
                key={label.id}
                value={label.id}
                keywords={[label.name]}
                selected={selected}
                onSelect={() =>
                  onChange(selected ? value.filter(({ id }) => id !== label.id) : [...value, label])
                }
              >
                <LabelChip label={label} />
              </PickerItem>
            );
          })}
          {offer && (
            <PickerItem
              forceMount
              value="create"
              keywords={[offer]}
              selected={false}
              onSelect={() => createLabel(offer)}
            >
              {t('labels.create', { name: offer })}
            </PickerItem>
          )}
        </>
      )}
    >
      {null}
    </Picker>
  );
}
