import type { SprintOverviewResponse } from '@takt/contracts';
import { displayVelocity, isSprintOverloaded } from './velocity';

/** One item of the readiness checklist of a planned sprint. */
export type SprintReadinessItem =
  | { id: 'hasIssues'; passed: boolean }
  | { id: 'allEstimated'; passed: boolean; unestimated: number }
  | {
      id: 'withinVelocity';
      passed: boolean;
      points: number;
      velocity: number;
      velocitySprints: number;
    };

/** Builds the readiness checklist of a sprint. It only informs and never blocks the start. */
export function sprintReadiness({
  progress,
  velocity,
  velocitySprints,
}: SprintOverviewResponse): SprintReadinessItem[] {
  if (!progress) return [];
  const { issues, points, unestimatedIssues } = progress;
  const items: SprintReadinessItem[] = [
    { id: 'hasIssues', passed: issues > 0 },
    {
      id: 'allEstimated',
      passed: issues > 0 && unestimatedIssues === 0,
      unestimated: unestimatedIssues,
    },
  ];
  const shown = displayVelocity(velocity);
  if (shown !== null) {
    items.push({
      id: 'withinVelocity',
      passed: !isSprintOverloaded(points, velocity),
      points,
      velocity: shown,
      velocitySprints,
    });
  }
  return items;
}
