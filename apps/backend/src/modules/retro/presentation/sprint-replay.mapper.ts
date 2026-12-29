import { type SprintReplayResponse, sprintReplayResponseSchema } from '@takt/contracts';
import type { SprintReplayView } from '../application/use-cases/get-sprint-replay.use-case.js';

export function toSprintReplayResponse(
  replay: SprintReplayView,
  projectKey: string,
): SprintReplayResponse {
  const { completedOn, cardiogram, confidenceTrend, stalled, blocked } = replay;
  return sprintReplayResponseSchema.parse({
    completedOn: completedOn.toString(),
    cardiogram: cardiogram && {
      days: cardiogram.days.map((day) => ({ ...day, date: day.date.toString() })),
    },
    confidenceTrend: confidenceTrend.map((day) => ({ ...day, date: day.date.toString() })),
    stalled: { ...stalled, issues: stalled.issues.map((issue) => withKey(issue, projectKey)) },
    blocked: { ...blocked, issues: blocked.issues.map((issue) => withKey(issue, projectKey)) },
  });
}

function withKey<T extends { number: number }>({ number, ...issue }: T, projectKey: string) {
  return { ...issue, key: `${projectKey}-${number}` };
}
