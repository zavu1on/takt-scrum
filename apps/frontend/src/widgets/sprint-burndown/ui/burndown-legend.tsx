import { useTranslation } from 'react-i18next';

/** Explains the lines and the marks of the chart. */
export function BurndownLegend({ withScopeChanges }: { withScopeChanges: boolean }) {
  const { t } = useTranslation('reports');
  return (
    <ul
      aria-label={t('burndown.legend.label')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-muted-foreground" />
        {t('burndown.legend.ideal')}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="w-5 border-t-2 border-primary" />
        {t('burndown.legend.remaining')}
      </li>
      {withScopeChanges && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rotate-45 bg-foreground" />
          {t('burndown.legend.scopeChange')}
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-3 rounded-[2px] border border-border bg-muted" />
        {t('burndown.legend.offDay')}
      </li>
    </ul>
  );
}
