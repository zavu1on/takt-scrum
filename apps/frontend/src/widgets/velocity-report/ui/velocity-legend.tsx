import { useTranslation } from 'react-i18next';

/** Explains the columns and the line of the chart. */
export function VelocityLegend() {
  const { t } = useTranslation('reports');
  return (
    <ul
      aria-label={t('velocity.legend.label')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="size-3 rounded-[2px] border-2 border-muted-foreground"
        />
        {t('velocity.legend.committed')}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-3 rounded-[2px] bg-primary" />
        {t('velocity.legend.completed')}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-foreground" />
        {t('velocity.legend.average')}
      </li>
    </ul>
  );
}
