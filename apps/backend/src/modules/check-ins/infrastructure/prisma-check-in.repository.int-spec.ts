import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import { CheckInText } from '../domain/check-in-text.js';
import { CheckIn, type CheckInState } from '../domain/check-in.js';
import { CheckInAlreadySentError } from '../domain/check-ins.errors.js';
import { Confidence } from '../domain/confidence.js';
import { LinkedIssues } from '../domain/linked-issues.js';
import { PrismaCheckInRepository } from './prisma-check-in.repository.js';

const MONDAY = CalendarDate.parse('2027-01-11');

describe('PrismaCheckInRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let checkIns: PrismaCheckInRepository;

  const aScene = async () => {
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
    const sprintId = newId();
    await prisma.sprint.create({
      data: {
        id: sprintId,
        organizationId,
        projectId,
        number: 1,
        name: 'Спринт 1',
        status: 'active',
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    const userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Борис',
        email: `boris-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    return { organizationId, sprintId, userId };
  };

  const aCheckIn = (scene: Awaited<ReturnType<typeof aScene>>, state: Partial<CheckInState> = {}) =>
    CheckIn.restore({
      ...scene,
      id: newId(),
      date: MONDAY,
      doneText: CheckInText.create('Сделал'),
      planText: CheckInText.create('Сделаю'),
      blockersText: CheckInText.create('Жду ревью'),
      confidence: Confidence.of(4),
      linkedIssues: LinkedIssues.none(),
      createdAt: new Date('2027-01-11T07:00:00Z'),
      ...state,
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    checkIns = new PrismaCheckInRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads back the answers of a saved check-in', async () => {
    const scene = await aScene();
    const checkIn = aCheckIn(scene);

    await checkIns.add(checkIn);

    expect(await checkIns.find(scene.sprintId, scene.userId, MONDAY)).toEqual(checkIn);
  });

  it('reads back the linked issues in their order', async () => {
    const scene = await aScene();
    const [first, second] = [newId(), newId()];
    await checkIns.add(aCheckIn(scene, { linkedIssues: LinkedIssues.of([second, first]) }));

    const found = await checkIns.find(scene.sprintId, scene.userId, MONDAY);

    expect(found?.linkedIssues.ids).toEqual([second, first]);
  });

  it('reads back a check-in without blockers', async () => {
    const scene = await aScene();
    await checkIns.add(aCheckIn(scene, { blockersText: null }));

    const found = await checkIns.find(scene.sprintId, scene.userId, MONDAY);

    expect(found?.blockersText).toBeNull();
  });

  it('finds nothing for another day', async () => {
    const scene = await aScene();
    await checkIns.add(aCheckIn(scene));

    const tuesday = MONDAY.addDays(1);

    expect(await checkIns.find(scene.sprintId, scene.userId, tuesday)).toBeNull();
  });

  it('refuses a second check-in of the same day and keeps the first one', async () => {
    const scene = await aScene();
    await checkIns.add(aCheckIn(scene));

    await expect(checkIns.add(aCheckIn(scene, { confidence: Confidence.of(2) }))).rejects.toThrow(
      CheckInAlreadySentError,
    );

    const found = await checkIns.find(scene.sprintId, scene.userId, MONDAY);
    expect(found?.confidence.level).toBe(4);
  });

  it('saves only one of two concurrent check-ins', async () => {
    const scene = await aScene();

    const results = await Promise.allSettled([
      checkIns.add(aCheckIn(scene)),
      checkIns.add(aCheckIn(scene)),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')?.reason).toBeInstanceOf(
      CheckInAlreadySentError,
    );
    expect(await prisma.checkIn.count({ where: { sprintId: scene.sprintId } })).toBe(1);
  });

  /** Another author and another sprint of the same project, for the reads of the digest. */
  const aUser = async () => {
    const id = newId();
    await prisma.user.create({
      data: {
        id,
        name: 'Анна',
        email: `anna-${id}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    return id;
  };

  const anotherSprint = async (scene: Awaited<ReturnType<typeof aScene>>) => {
    const { projectId } = await prisma.sprint.findUniqueOrThrow({ where: { id: scene.sprintId } });
    const id = newId();
    await prisma.sprint.create({
      data: {
        id,
        organizationId: scene.organizationId,
        projectId,
        number: 2,
        name: 'Спринт 2',
        status: 'planned',
        startDate: new Date('2027-01-18'),
        endDate: new Date('2027-01-31'),
      },
    });
    return id;
  };

  it('lists the check-ins of the sprint on the day in the order of sending', async () => {
    const scene = await aScene();
    const later = aCheckIn(scene, {
      userId: await aUser(),
      createdAt: new Date('2027-01-11T09:00:00Z'),
    });
    const earlier = aCheckIn(scene, { createdAt: new Date('2027-01-11T08:00:00Z') });
    await checkIns.add(later);
    await checkIns.add(earlier);
    await checkIns.add(aCheckIn(scene, { date: MONDAY.addDays(-3) }));
    await checkIns.add(aCheckIn(scene, { sprintId: await anotherSprint(scene) }));

    expect(await checkIns.listByDay(scene.sprintId, MONDAY)).toEqual([earlier, later]);
  });

  it('gives the day and the confidence of every check-in of the sprint', async () => {
    const scene = await aScene();
    const friday = MONDAY.addDays(-3);
    await checkIns.add(aCheckIn(scene, { date: friday, confidence: Confidence.of(2) }));
    await checkIns.add(aCheckIn(scene, { confidence: Confidence.of(5) }));
    await checkIns.add(aCheckIn(scene, { userId: await aUser(), confidence: Confidence.of(3) }));
    await checkIns.add(aCheckIn(scene, { sprintId: await anotherSprint(scene) }));

    const reports = await checkIns.confidenceByDay(scene.sprintId);

    expect(
      reports.map(({ date, confidence }) => `${date.toString()} ${confidence.level}`).toSorted(),
    ).toEqual(['2027-01-08 2', '2027-01-11 3', '2027-01-11 5']);
  });

  it('gives the author, day and confidence of the check-ins of the window, both ends included', async () => {
    const scene = await aScene();
    const otherUserId = await aUser();
    const day = (text: string) => CalendarDate.parse(text);
    const report = (date: string, level: number, state: Partial<CheckInState> = {}) =>
      checkIns.add(
        aCheckIn(scene, { date: day(date), confidence: Confidence.of(level), ...state }),
      );
    await report('2027-01-07', 1);
    await report('2027-01-08', 4);
    await report('2027-01-11', 2);
    await report('2027-01-11', 3, { userId: otherUserId });
    await report('2027-01-12', 5);
    await report('2027-01-11', 5, { sprintId: await anotherSprint(scene) });

    const reports = await checkIns.reportsBetween(
      scene.sprintId,
      day('2027-01-08'),
      day('2027-01-11'),
    );

    expect(reports).toHaveLength(3);
    expect(reports).toEqual(
      expect.arrayContaining([
        { userId: scene.userId, date: day('2027-01-08'), confidence: Confidence.of(4) },
        { userId: scene.userId, date: day('2027-01-11'), confidence: Confidence.of(2) },
        { userId: otherUserId, date: day('2027-01-11'), confidence: Confidence.of(3) },
      ]),
    );
  });
});
