import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  type AuthoredConfidenceReport,
  CheckInRepository,
} from '../application/ports/check-in.repository.js';
import type { CheckIn } from '../domain/check-in.js';
import type { ConfidenceReport } from '../domain/confidence-trend.js';
import { CheckInAlreadySentError } from '../domain/check-ins.errors.js';
import { Confidence } from '../domain/confidence.js';
import { checkInMapper } from './check-in.mapper.js';

@Injectable()
export class PrismaCheckInRepository extends CheckInRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(checkIn: CheckIn): Promise<void> {
    try {
      await this.prisma.db.checkIn.create({ data: checkInMapper.toColumns(checkIn) });
    } catch (error) {
      // A new id is unique, so only the index of one check-in per day can reject the insert.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new CheckInAlreadySentError('The check-in of today is already sent');
      }
      throw error;
    }
  }

  async find(sprintId: string, userId: string, date: CalendarDate): Promise<CheckIn | null> {
    const row = await this.prisma.db.checkIn.findUnique({
      where: {
        sprintId_userId_date: { sprintId, userId, date: new Date(date.toString()) },
      },
    });
    return row === null ? null : checkInMapper.toDomain(row);
  }

  async listByDay(sprintId: string, date: CalendarDate): Promise<CheckIn[]> {
    const rows = await this.prisma.db.checkIn.findMany({
      where: { sprintId, date: new Date(date.toString()) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => checkInMapper.toDomain(row));
  }

  async confidenceByDay(sprintId: string): Promise<ConfidenceReport[]> {
    const rows = await this.prisma.db.checkIn.findMany({
      where: { sprintId },
      select: { date: true, confidence: true },
    });
    return rows.map((row) => ({
      date: checkInMapper.toDay(row.date),
      confidence: Confidence.of(row.confidence),
    }));
  }

  async reportsBetween(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<AuthoredConfidenceReport[]> {
    const rows = await this.prisma.db.checkIn.findMany({
      where: {
        sprintId,
        date: { gte: new Date(from.toString()), lte: new Date(to.toString()) },
      },
      select: { userId: true, date: true, confidence: true },
    });
    return rows.map((row) => ({
      userId: row.userId,
      date: checkInMapper.toDay(row.date),
      confidence: Confidence.of(row.confidence),
    }));
  }
}
