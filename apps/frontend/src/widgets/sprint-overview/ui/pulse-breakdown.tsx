import type { PulseComponent } from '@takt/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

/** The button that opens the parts of the score inside the section of the Pulse. */
export function PulseBreakdown({ components }: { components: PulseComponent[] }) {
  const { t } = useTranslation('pulse');
  const [expanded, setExpanded] = useState(false);
  const blockId = useId();
  const toPercent = (share: number) => t('breakdown.percent', { value: Math.round(share * 100) });
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        aria-expanded={expanded}
        aria-controls={expanded ? blockId : undefined}
        onClick={() => setExpanded((value) => !value)}
      >
        {t('breakdown.button')}
      </Button>
      {expanded && (
        <div id={blockId} className="flex flex-col gap-2">
          <p className="text-sm">{t('breakdown.formula')}</p>
          <p className="text-sm text-muted-foreground">{t('breakdown.missing')}</p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-0">{t('breakdown.component')}</TableHead>
                <TableHead className="text-right">{t('breakdown.value')}</TableHead>
                <TableHead className="pr-0 text-right">{t('breakdown.weight')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {components.map(({ kind, value, weight }) => (
                <TableRow key={kind}>
                  {/* The meaning stands under the name, so the table fits a narrow screen. */}
                  <TableHead scope="row" className="h-auto py-2 pl-0 whitespace-normal">
                    {t(`component.${kind}.name`)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {t(`component.${kind}.meaning`)}
                    </span>
                  </TableHead>
                  <TableCell className="text-right tabular-nums">
                    {value === null ? t('breakdown.noData') : toPercent(value)}
                  </TableCell>
                  <TableCell className="pr-0 text-right tabular-nums">
                    {weight === null ? (
                      <span aria-hidden="true">{t('breakdown.noWeight')}</span>
                    ) : (
                      toPercent(weight)
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
