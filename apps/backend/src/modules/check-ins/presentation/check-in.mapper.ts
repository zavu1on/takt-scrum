import {
  checkInDigestResponseSchema,
  checkInDraftResponseSchema,
  checkInSchema,
  myCheckInResponseSchema,
  todayCheckInsResponseSchema,
  type CheckIn as CheckInBody,
  type CheckInDigestResponse,
  type CheckInDraftResponse,
  type MyCheckInResponse,
  type TodayCheckInsResponse,
} from '@takt/contracts';
import type { LinkedIssueRef } from '../application/ports/check-in-issues.js';
import type { MovedIssue } from '../application/ports/moved-issues.js';
import type { CheckInDigest } from '../application/use-cases/get-check-in-digest.use-case.js';
import type { TodayCheckIn } from '../application/use-cases/list-today-check-ins.use-case.js';
import type { MyCheckIn } from '../application/use-cases/get-my-check-in.use-case.js';
import type { CheckIn } from '../domain/check-in.js';

/** @param linkedIssues the linked issues of the check-in that still exist, in their order */
export function toCheckInBody(
  checkIn: CheckIn,
  linkedIssues: readonly LinkedIssueRef[],
): CheckInBody {
  return checkInSchema.parse({
    id: checkIn.id,
    sprintId: checkIn.sprintId,
    date: checkIn.date.toString(),
    doneText: checkIn.doneText.value,
    planText: checkIn.planText.value,
    blockersText: checkIn.blockersText?.value ?? null,
    confidence: checkIn.confidence.level,
    linkedIssues,
  });
}

export function toMyCheckInBody(mine: MyCheckIn): MyCheckInResponse {
  const { canCheckIn, checkIn, linkedIssues } = mine;
  return myCheckInResponseSchema.parse({
    canCheckIn,
    checkIn: checkIn === null ? null : toCheckInBody(checkIn, linkedIssues),
  });
}

export function toCheckInDigestBody(digest: CheckInDigest): CheckInDigestResponse {
  const { date, isWorkingDay, checkIns, missing, averageConfidence, trend } = digest;
  return checkInDigestResponseSchema.parse({
    date: date.toString(),
    isWorkingDay,
    checkIns: checkIns.map(({ author, checkIn, linkedIssues }) => ({
      author,
      checkIn: toCheckInBody(checkIn, linkedIssues),
    })),
    missing,
    averageConfidence,
    trend: trend.map((day) => ({
      date: day.date.toString(),
      averageConfidence: day.averageConfidence,
    })),
  });
}

export function toCheckInDraftBody(issues: readonly MovedIssue[]): CheckInDraftResponse {
  return checkInDraftResponseSchema.parse({ issues });
}

export function toTodayCheckInsBody(sprints: readonly TodayCheckIn[]): TodayCheckInsResponse {
  return todayCheckInsResponseSchema.parse({ sprints });
}
