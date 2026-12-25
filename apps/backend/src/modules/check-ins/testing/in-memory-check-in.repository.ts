import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  type AuthoredConfidenceReport,
  CheckInRepository,
} from '../application/ports/check-in.repository.js';
import type { CheckIn } from '../domain/check-in.js';
import type { ConfidenceReport } from '../domain/confidence-trend.js';
import { CheckInAlreadySentError } from '../domain/check-ins.errors.js';

export class InMemoryCheckInRepository extends CheckInRepository {
  private readonly checkIns: CheckIn[] = [];

  all(): readonly CheckIn[] {
    return this.checkIns;
  }

  /** Keeps the first `count` check-ins, which undoes the later ones. */
  truncate(count: number): void {
    this.checkIns.length = count;
  }

  async add(checkIn: CheckIn): Promise<void> {
    if ((await this.find(checkIn.sprintId, checkIn.userId, checkIn.date)) !== null) {
      throw new CheckInAlreadySentError('The check-in of today is already sent');
    }
    this.checkIns.push(checkIn);
  }

  async find(sprintId: string, userId: string, date: CalendarDate): Promise<CheckIn | null> {
    const found = this.checkIns.find(
      (checkIn) =>
        checkIn.sprintId === sprintId && checkIn.userId === userId && checkIn.date.equals(date),
    );
    return found ?? null;
  }

  async listByDay(sprintId: string, date: CalendarDate): Promise<CheckIn[]> {
    return this.checkIns
      .filter((checkIn) => checkIn.sprintId === sprintId && checkIn.date.equals(date))
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async confidenceByDay(sprintId: string): Promise<ConfidenceReport[]> {
    return this.checkIns
      .filter((checkIn) => checkIn.sprintId === sprintId)
      .map(({ date, confidence }) => ({ date, confidence }));
  }

  async reportsBetween(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<AuthoredConfidenceReport[]> {
    return this.checkIns
      .filter(
        (checkIn) =>
          checkIn.sprintId === sprintId &&
          !checkIn.date.isBefore(from) &&
          !to.isBefore(checkIn.date),
      )
      .map(({ userId, date, confidence }) => ({ userId, date, confidence }));
  }
}
