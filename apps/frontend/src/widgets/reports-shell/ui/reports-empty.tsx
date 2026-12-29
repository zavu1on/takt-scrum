import type { ReactNode } from 'react';

/** Says in place of a report why there is nothing to show yet. */
export function ReportsEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed p-6">
      <p className="font-display text-xl leading-tight font-bold">{children}</p>
    </div>
  );
}
