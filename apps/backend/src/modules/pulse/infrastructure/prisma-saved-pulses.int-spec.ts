import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { holdUntilBlocking } from '../../../../test/lock-order.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { UnitOfWork } from '../../../prisma/unit-of-work.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import type { PulseCalculationToSave } from '../application/ports/saved-pulses.js';
import { PulseComponentKinds } from '../domain/pulse-component.js';
import { FlowReason, PaceReason, PulseStuckStates, PulseUnits } from '../domain/pulse-reason.js';
import { PulseConfig } from '../domain/pulse-config.js';
import { PrismaSavedPulses } from './prisma-saved-pulses.js';

const MONDAY = CalendarDate.parse('2027-01-11');

describe('PrismaSavedPulses', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let saved: PrismaSavedPulses;
  let unitOfWork: UnitOfWork;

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
        // Not active, so the snapshot job of another test file does not measure it.
        status: 'planned',
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    return { organizationId, sprintId };
  };

  const aCalculation = async (
    scene: Awaited<ReturnType<typeof aScene>>,
    state: Partial<PulseCalculationToSave> = {},
  ): Promise<PulseCalculationToSave> => ({
    ...scene,
    day: MONDAY,
    score: 100,
    breakdown: [],
    reasons: [],
    measuredNo: await saved.nextNumber(),
    ...state,
  });

  /** `save` locks the row, so it runs inside a unit of work. */
  const save = (calculation: PulseCalculationToSave) =>
    unitOfWork.run(() => saved.save(calculation));

  const read = async (sprintId: string) => (await saved.find([sprintId])).get(sprintId);
  const isFresh = async (sprintId: string) =>
    (await read(sprintId))?.isFresh(MONDAY, PulseConfig.default());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    saved = new PrismaSavedPulses(prisma);
    unitOfWork = app.get(UnitOfWork);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads back the composition and the reasons of a saved Pulse', async () => {
    const scene = await aScene();
    const stuck = { id: newId(), number: 2, title: 'Вход', state: PulseStuckStates.Blocked };
    const calculation = await aCalculation(scene, {
      score: 76,
      breakdown: [
        { kind: PulseComponentKinds.Pace, value: 1, weight: 1 },
        { kind: PulseComponentKinds.Confidence, value: null, weight: null },
      ],
      reasons: [new FlowReason(2, [stuck]), new PaceReason(PulseUnits.Points, 0.15, 3)],
    });

    await save(calculation);

    const found = await read(scene.sprintId);
    expect(found).toMatchObject({ sprintId: scene.sprintId, changedNo: 0 });
    expect(found?.calculation).toEqual({
      day: MONDAY,
      score: 76,
      breakdown: calculation.breakdown,
      reasons: calculation.reasons,
      measuredNo: calculation.measuredNo,
      ageMinutes: expect.closeTo(0, 0),
    });
    expect(found?.calculation?.reasons[0]).toBeInstanceOf(FlowReason);
  });

  it('gives nothing for a sprint that was never measured or changed', async () => {
    const { sprintId } = await aScene();

    expect(await saved.find([sprintId])).toEqual(new Map());
    expect(await saved.find([])).toEqual(new Map());
  });

  it('keeps a change that came before the first calculation was saved', async () => {
    const scene = await aScene();
    const calculation = await aCalculation(scene);

    await saved.markChanged(scene.organizationId, scene.sprintId);
    expect((await read(scene.sprintId))?.calculation).toBeNull();
    await save(calculation);

    expect((await read(scene.sprintId))?.calculation?.score).toBe(100);
    expect(await isFresh(scene.sprintId)).toBe(false);
  });

  it('keeps a change that came between the number and the save of a calculation', async () => {
    const scene = await aScene();
    await save(await aCalculation(scene));
    expect(await isFresh(scene.sprintId)).toBe(true);
    const calculation = await aCalculation(scene);

    await saved.markChanged(scene.organizationId, scene.sprintId);
    await save(calculation);

    expect(await isFresh(scene.sprintId)).toBe(false);
  });

  it('counts a calculation that was started after the change as fresh', async () => {
    const scene = await aScene();
    await saved.markChanged(scene.organizationId, scene.sprintId);

    await save(await aCalculation(scene, { score: 76 }));

    expect(await isFresh(scene.sprintId)).toBe(true);
  });

  it('does not let an older calculation replace a newer one', async () => {
    const scene = await aScene();
    const before = await aCalculation(scene, { score: 100 });
    const after = await aCalculation(scene, { score: 76 });

    await save(after);
    await save(before);

    expect((await read(scene.sprintId))?.calculation).toMatchObject({
      score: 76,
      measuredNo: after.measuredNo,
    });
  });

  it('keeps the newest calculation and the change when writes run at the same time', async () => {
    const scene = await aScene();
    const calculations = [];
    for (let score = 1; score <= 8; score += 1) {
      calculations.push(await aCalculation(scene, { score }));
    }

    await Promise.all([
      ...calculations.map((calculation) => save(calculation)),
      saved.markChanged(scene.organizationId, scene.sprintId),
      saved.markChanged(scene.organizationId, scene.sprintId),
    ]);

    const found = await read(scene.sprintId);
    expect(found?.calculation?.score).toBe(8);
    expect(found?.changedNo).toBeGreaterThan(calculations[7]!.measuredNo);
  });

  it('counts the age by the clock of the database', async () => {
    const scene = await aScene();
    await save(await aCalculation(scene));
    await prisma.$executeRaw`
      UPDATE sprint_pulses SET measured_at = now() - interval '14 minutes'
      WHERE sprint_id = ${scene.sprintId}::uuid`;

    expect((await read(scene.sprintId))?.calculation?.ageMinutes).toBeCloseTo(14, 0);
  });

  it('gives the score that a calculation has replaced', async () => {
    const scene = await aScene();

    expect(await save(await aCalculation(scene, { score: 59 }))).toEqual({ previousScore: null });
    expect(await save(await aCalculation(scene, { score: 35 }))).toEqual({ previousScore: 59 });
  });

  it('gives no previous score when the sprint has a change and no calculation yet', async () => {
    const scene = await aScene();
    await saved.markChanged(scene.organizationId, scene.sprintId);

    expect(await save(await aCalculation(scene))).toEqual({ previousScore: null });
  });

  it('gives null for a calculation that is older than the saved one', async () => {
    const scene = await aScene();
    const before = await aCalculation(scene, { score: 100 });
    await save(await aCalculation(scene, { score: 76 }));

    expect(await save(before)).toBeNull();
  });

  it('gives a writer that had to wait the score of the writer before it', async () => {
    const scene = await aScene();
    await save(await aCalculation(scene, { score: 59 }));
    const first = await aCalculation(scene, { score: 35 });
    const second = await aCalculation(scene, { score: 20 });
    // Holds the first transaction after its save until the second one waits for it.
    const hold = holdUntilBlocking(prisma, saved, 'save');

    const firstSave = save(first);
    await hold.reached;
    const results = await Promise.all([firstSave, save(second)]);
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(results).toEqual([{ previousScore: 59 }, { previousScore: 35 }]);
  });
});
