export enum ScopeLogKinds {
  Added = 'added',
  Removed = 'removed',
  EstimateChanged = 'estimate_changed',
}

/** One change of the scope of an active sprint, with the estimate of the issue before and after it. */
export interface ScopeLogEntry {
  issueId: string;
  kind: ScopeLogKinds;
  pointsBefore: number | null;
  pointsAfter: number | null;
}
