import type { VelocityReportSprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

/** The values of the chart with the names of the sprints, which lead to their pages. */
export function VelocityTable({ sprints }: { sprints: VelocityReportSprint[] }) {
  const { t } = useTranslation('reports');
  return (
    <Table aria-label={t('velocity.table.title')}>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-0">{t('velocity.table.number')}</TableHead>
          <TableHead>{t('velocity.table.sprint')}</TableHead>
          <TableHead className="text-right">{t('velocity.table.committed')}</TableHead>
          <TableHead className="pr-0 text-right">{t('velocity.table.completed')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sprints.map(({ number, name, committedPoints, completedPoints }) => (
          <TableRow key={number}>
            <TableCell className="pl-0 tabular-nums">{number}</TableCell>
            {/* The name wraps, else a long one would push the table out of a narrow screen. */}
            <TableCell className="w-full whitespace-normal wrap-anywhere">
              {/* Two levels up: from `reports/velocity` to the project. */}
              <Link
                to={`../../sprints/${number}`}
                className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {name}
              </Link>
            </TableCell>
            <TableCell className="text-right tabular-nums">{committedPoints}</TableCell>
            <TableCell className="pr-0 text-right tabular-nums">{completedPoints}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
