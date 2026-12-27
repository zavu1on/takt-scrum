import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import { PulseComponentKinds } from '../domain/pulse-component.js';
import {
  FlowReason,
  PaceReason,
  PulseStuckStates,
  PulseUnits,
  ScopeReason,
} from '../domain/pulse-reason.js';
import { PulseSnapshot, type PulseSnapshotState } from '../domain/pulse-snapshot.js';
import { PrismaPulseSnapshots } from './prisma-pulse-snapshots.js';

const day = (text: string) => CalendarDate.parse(text);

describe('PrismaPulseSnapshots', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let snapshots: PrismaPulseSnapshots;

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
        // Not active, so the snapshot job of another test file does not add rows to it.
        status: 'planned',
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    return { organizationId, sprintId };
  };

  const aSnapshot = (
    scene: Awaited<ReturnType<typeof aScene>>,
    state: Partial<PulseSnapshotState> = {},
  ) =>
    PulseSnapshot.restore({
      ...scene,
      id: newId(),
      date: day('2027-01-11'),
      score: 79,
      components: [],
      reasons: [],
      createdAt: new Date('2027-01-11T15:00:00Z'),
      ...state,
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    snapshots = new PrismaPulseSnapshots(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads the snapshots of a sprint from the earliest day', async () => {
    const scene = await aScene();
    const other = await aScene();
    const monday = aSnapshot(scene, { date: day('2027-01-11') });
    const friday = aSnapshot(scene, { date: day('2027-01-08'), score: 72 });
    await snapshots.add(monday);
    await snapshots.add(friday);
    await snapshots.add(aSnapshot(other));

    expect(await snapshots.listBySprint(scene.sprintId)).toStrictEqual([friday, monday]);
  });

  it('reads back the composition and the reasons', async () => {
    const scene = await aScene();
    const snapshot = aSnapshot(scene, {
      components: [
        { kind: PulseComponentKinds.Pace, value: 0.4, weight: 0.35 },
        { kind: PulseComponentKinds.Confidence, value: null, weight: null },
      ],
      reasons: [
        new PaceReason(PulseUnits.Points, 0.15, 3),
        new ScopeReason(PulseUnits.Points, { size: 3, share: 0.15 }, { size: 0, share: 0 }),
        new FlowReason(2, [
          { id: newId(), number: 7, title: 'Форма входа', state: PulseStuckStates.Blocked },
        ]),
      ],
    });

    await snapshots.add(snapshot);

    expect(await snapshots.listBySprint(scene.sprintId)).toStrictEqual([snapshot]);
  });

  it('keeps the first snapshot of a day when a second one is added', async () => {
    const scene = await aScene();
    const first = aSnapshot(scene);
    await snapshots.add(first);

    await snapshots.add(
      aSnapshot(scene, { score: 56, createdAt: new Date('2027-01-11T15:15:00Z') }),
    );

    expect(await snapshots.listBySprint(scene.sprintId)).toStrictEqual([first]);
  });

  it('adds one snapshot without an error when two calls run at the same time', async () => {
    const scene = await aScene();

    await Promise.all([snapshots.add(aSnapshot(scene)), snapshots.add(aSnapshot(scene))]);

    expect(await snapshots.listBySprint(scene.sprintId)).toHaveLength(1);
  });

  it('names those of the listed sprints that have a snapshot of the day', async () => {
    const monday = await aScene();
    const friday = await aScene();
    const unlisted = await aScene();
    await snapshots.add(aSnapshot(monday));
    await snapshots.add(aSnapshot(friday, { date: day('2027-01-08') }));
    await snapshots.add(aSnapshot(unlisted));

    const sprintIds = [monday.sprintId, friday.sprintId];

    expect(await snapshots.sprintsWithSnapshot(sprintIds, day('2027-01-11'))).toEqual([
      monday.sprintId,
    ]);
  });
});
