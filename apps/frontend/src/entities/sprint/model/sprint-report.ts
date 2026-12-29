import type { SprintReport } from '@takt/contracts';

/** A number of the report: one of the six sums. */
export type SprintReportRowId = keyof SprintReport['points'];

/**
 * The issues behind each number of the report.
 * An issue stands in one row of its origin, in one row of its outcome, and also in
 * `estimateChange` when its estimate has changed.
 */
export function sprintReportRows({
  issues,
}: SprintReport): Record<SprintReportRowId, SprintReport['issues']> {
  return {
    committed: issues.filter((issue) => issue.committed),
    added: issues.filter((issue) => !issue.committed),
    estimateChange: issues.filter((issue) => issue.firstPoints !== issue.lastPoints),
    completed: issues.filter((issue) => issue.outcome === 'done'),
    carriedOver: issues.filter((issue) => issue.outcome === 'carried_over'),
    removed: issues.filter((issue) => issue.outcome === 'removed'),
  };
}
