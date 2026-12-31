// The report of `pnpm lighthouse`: medians of the runs of each page and the limits they miss.

/** What one Lighthouse run says about a page. Scores are from 0 to 100. */
export interface LighthouseRun {
  performance: number;
  accessibility: number;
  lcpMs: number;
  cls: number;
}

export interface MeasuredPage {
  name: string;
  path: string;
  runs: LighthouseRun[];
  /** True for the pages that must also show their largest content in time. */
  checksLcp?: boolean;
}

type Metric = keyof LighthouseRun;

const METRICS: Record<Metric, { title: string; format: (value: number) => string }> = {
  performance: { title: 'Performance', format: String },
  accessibility: { title: 'Accessibility', format: String },
  lcpMs: { title: 'LCP', format: (ms) => `${(ms / 1000).toFixed(2)} s` },
  cls: { title: 'CLS', format: (cls) => cls.toFixed(3) },
};

const LIMITS: Array<{ metric: Metric; min?: number; max?: number }> = [
  { metric: 'performance', min: 90 },
  { metric: 'accessibility', min: 95 },
  { metric: 'lcpMs', max: 2500 },
  { metric: 'cls', max: 0.1 },
];

function median(values: number[]): number {
  if (values.length === 0) throw new Error('a page without runs has no median');
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function medians(runs: LighthouseRun[]): LighthouseRun {
  const of = (metric: Metric) => median(runs.map((run) => run[metric]));
  return {
    performance: of('performance'),
    accessibility: of('accessibility'),
    lcpMs: of('lcpMs'),
    cls: of('cls'),
  };
}

function formatTable(rows: string[][]): string {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths[column]!))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

/**
 * Takes the median of the runs of each page and compares it with the limits.
 * @returns The table of the medians and one line for each missed limit.
 */
export function lighthouseReport(pages: MeasuredPage[]): { table: string; failures: string[] } {
  const metrics = Object.keys(METRICS) as Metric[];
  const rows = [['Page', 'Address', ...metrics.map((metric) => METRICS[metric].title)]];
  const failures: string[] = [];

  for (const { name, path, runs, checksLcp } of pages) {
    const result = medians(runs);
    rows.push([name, path, ...metrics.map((metric) => METRICS[metric].format(result[metric]))]);

    for (const { metric, min, max } of LIMITS) {
      if (metric === 'lcpMs' && !checksLcp) continue;
      const value = result[metric];
      const { title, format } = METRICS[metric];
      const miss = (limit: number, words: string) =>
        failures.push(
          `${name} (${path}): ${title} is ${format(value)}, the limit is ${words} ${format(limit)}`,
        );
      if (min !== undefined && value < min) miss(min, 'at least');
      if (max !== undefined && value > max) miss(max, 'at most');
    }
  }

  return { table: formatTable(rows), failures };
}
