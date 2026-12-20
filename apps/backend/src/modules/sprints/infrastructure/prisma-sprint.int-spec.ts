import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CalendarDate } from '../domain/calendar-date.js';
import { aSprint } from '../testing/sprint.factory.js';
import { PrismaSprintNumberSequence } from './prisma-sprint-number-sequence.js';
import { PrismaSprintRepository } from './prisma-sprint.repository.js';

describe('PrismaSprintRepository and PrismaSprintNumberSequence', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sprints: PrismaSprintRepository;
  let sequence: PrismaSprintNumberSequence;
  let unitOfWork: PrismaUnitOfWork;

  const aProject = async () => {
    const organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'Tkt', key: 'TKT', defaultSprintDays: 14 },
    });
    return { organizationId, projectId };
  };

  const store = async (
    project: { organizationId: string; projectId: string },
    options: Parameters<typeof aSprint>[0],
  ) => {
    const sprint = aSprint({ id: newId(), ...project, ...options });
    await sprints.add(sprint);
    return sprint;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    sprints = new PrismaSprintRepository(prisma);
    sequence = new PrismaSprintNumberSequence(prisma);
    unitOfWork = new PrismaUnitOfWork(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves a sprint and reads it back with the same days', async () => {
    const project = await aProject();
    const sprint = await store(project, {
      number: 1,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    });

    const [found] = await sprints.listPlanned(project.projectId);

    expect(found?.id).toBe(sprint.id);
    expect(found?.number).toBe(1);
    expect(found?.name.value).toBe('Спринт 1');
    expect(found?.status).toBe('planned');
    expect(found?.period.start.toString()).toBe('2027-01-04');
    expect(found?.period.end.toString()).toBe('2027-01-17');
    const row = await prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
    expect(row.startedAt).toBeNull();
    expect(row.goal).toBeNull();
  });

  it('hands out numbers 1 and 2 one after another', async () => {
    const project = await aProject();

    const first = await unitOfWork.run(() =>
      sequence.next(project.organizationId, project.projectId),
    );
    const second = await unitOfWork.run(() =>
      sequence.next(project.organizationId, project.projectId),
    );

    expect([first, second]).toEqual([1, 2]);
  });

  it('hands out different numbers to two concurrent transactions', async () => {
    const project = await aProject();

    const numbers = await Promise.all([
      unitOfWork.run(() => sequence.next(project.organizationId, project.projectId)),
      unitOfWork.run(() => sequence.next(project.organizationId, project.projectId)),
    ]);

    expect(numbers.toSorted()).toEqual([1, 2]);
  });

  it('peeks the next number without moving the counter', async () => {
    const project = await aProject();
    expect(await sequence.peek(project.projectId)).toBe(1);

    await unitOfWork.run(() => sequence.next(project.organizationId, project.projectId));

    expect(await sequence.peek(project.projectId)).toBe(2);
    expect(await sequence.peek(project.projectId)).toBe(2);
  });

  it('finds the latest end date, not the end of the last created sprint', async () => {
    const project = await aProject();
    await store(project, { number: 1, startDate: '2027-02-01', endDate: '2027-02-28' });
    await store(project, { number: 2, startDate: '2027-01-04', endDate: '2027-01-17' });

    const latest = await sprints.latestEndDate(project.projectId);

    expect(latest?.equals(CalendarDate.parse('2027-02-28'))).toBe(true);
  });

  it('returns null as the latest end date when the project has no sprints', async () => {
    const project = await aProject();
    expect(await sprints.latestEndDate(project.projectId)).toBeNull();
  });

  it('lists only the planned sprints of the project, ordered by start date and number', async () => {
    const project = await aProject();
    const other = await aProject();
    await store(project, { number: 1, startDate: '2027-02-01', endDate: '2027-02-14' });
    await store(project, { number: 2, startDate: '2027-01-04', endDate: '2027-01-17' });
    await store(project, { number: 3, startDate: '2027-01-04', endDate: '2027-01-10' });
    await store(other, { number: 1, startDate: '2027-01-01', endDate: '2027-01-02' });

    const listed = await sprints.listPlanned(project.projectId);

    expect(listed.map((sprint) => sprint.number)).toEqual([2, 3, 1]);
  });
});
