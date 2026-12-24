import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { CheckInRepository } from '../application/ports/check-in.repository.js';
import type { CheckIn } from '../domain/check-in.js';
import { CheckInAlreadySentError } from '../domain/check-ins.errors.js';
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
}
