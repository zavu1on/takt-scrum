import {
  checkInDraftResponseSchema,
  checkInSchema,
  myCheckInResponseSchema,
  todayCheckInsResponseSchema,
  type CheckIn as CheckInBody,
  type CheckInDraftResponse,
  type MyCheckInResponse,
  type TodayCheckInsResponse,
} from '@takt/contracts';
import type { MovedIssue } from '../application/ports/moved-issues.js';
import type { TodayCheckIn } from '../application/use-cases/list-today-check-ins.use-case.js';
import type { MyCheckIn } from '../application/use-cases/get-my-check-in.use-case.js';
import type { CheckIn } from '../domain/check-in.js';

export function toCheckInBody(checkIn: CheckIn): CheckInBody {
  return checkInSchema.parse({
    id: checkIn.id,
    sprintId: checkIn.sprintId,
    date: checkIn.date.toString(),
    doneText: checkIn.doneText.value,
    planText: checkIn.planText.value,
    blockersText: checkIn.blockersText?.value ?? null,
    confidence: checkIn.confidence.level,
  });
}

export function toMyCheckInBody({ canCheckIn, checkIn }: MyCheckIn): MyCheckInResponse {
  return myCheckInResponseSchema.parse({
    canCheckIn,
    checkIn: checkIn === null ? null : toCheckInBody(checkIn),
  });
}

export function toCheckInDraftBody(issues: readonly MovedIssue[]): CheckInDraftResponse {
  return checkInDraftResponseSchema.parse({ issues });
}

export function toTodayCheckInsBody(sprints: readonly TodayCheckIn[]): TodayCheckInsResponse {
  return todayCheckInsResponseSchema.parse({ sprints });
}
