import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { anIssueRow } from '../../issues/testing/issue-row.js';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChangeBase,
} from '../domain/sprint-scope-change.js';
import { SprintScopeItem } from '../domain/sprint-scope-item.js';
import { PrismaSprintScopeRepository } from './prisma-sprint-scope.repository.js';

describe('PrismaSprintScopeRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let scope: PrismaSprintScopeRepository;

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
        startedAt: new Date('2027-01-04T09:00:00Z'),
      },
    });
    const issueId = await anIssueRow(prisma, { organizationId, projectId }, 1, { storyPoints: 5 });
    const actorId = newId();
    await prisma.user.create({
      data: {
        id: actorId,
        name: 'actor',
        email: `actor-${actorId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    return { organizationId, projectId, sprintId, issueId, actorId };
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    scope = new PrismaSprintScopeRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('inserts a new record of an issue added after the start as not committed', async () => {
    const scene = await aScene();
    const at = new Date('2027-01-06T10:00:00Z');

    await scope.save(SprintScopeItem.addAfterStart({ ...scene, points: 5, at }));

    const row = await prisma.sprintIssue.findUniqueOrThrow({
      where: { sprintId_issueId: { sprintId: scene.sprintId, issueId: scene.issueId } },
    });
    expect(row).toMatchObject({
      organizationId: scene.organizationId,
      addedAt: at,
      removedAt: null,
      committed: false,
      pointsAtAdd: 5,
      outcome: null,
    });
  });

  it('returns null for an issue that never was in the sprint', async () => {
    const scene = await aScene();

    expect(await scope.find(scene.sprintId, scene.issueId)).toBeNull();
  });

  it('stores the removal time and the outcome of a removed record', async () => {
    const scene = await aScene();
    const item = SprintScopeItem.addAfterStart({
      ...scene,
      points: 5,
      at: new Date('2027-01-06T10:00:00Z'),
    });
    await scope.save(item);
    const removedAt = new Date('2027-01-07T11:00:00Z');

    const stored = await scope.find(scene.sprintId, scene.issueId);
    stored?.remove(removedAt);
    await scope.save(stored!);

    const row = await prisma.sprintIssue.findUniqueOrThrow({
      where: { sprintId_issueId: { sprintId: scene.sprintId, issueId: scene.issueId } },
    });
    expect(row.removedAt).toEqual(removedAt);
    expect(row.outcome).toBe('removed');
  });

  it('clears the removal on return and keeps the first addition, the estimate and the commitment', async () => {
    const scene = await aScene();
    const addedAt = new Date('2027-01-04T09:00:00Z');
    await prisma.sprintIssue.create({
      data: {
        sprintId: scene.sprintId,
        issueId: scene.issueId,
        organizationId: scene.organizationId,
        addedAt,
        removedAt: new Date('2027-01-07T11:00:00Z'),
        committed: true,
        pointsAtAdd: 3,
        outcome: 'removed',
      },
    });

    const stored = await scope.find(scene.sprintId, scene.issueId);
    stored?.readd();
    await scope.save(stored!);

    const row = await prisma.sprintIssue.findUniqueOrThrow({
      where: { sprintId_issueId: { sprintId: scene.sprintId, issueId: scene.issueId } },
    });
    expect(row).toMatchObject({
      addedAt,
      removedAt: null,
      outcome: null,
      committed: true,
      pointsAtAdd: 3,
    });
  });

  it('reads a stored record back', async () => {
    const scene = await aScene();
    const addedAt = new Date('2027-01-06T10:00:00Z');
    await scope.save(SprintScopeItem.addAfterStart({ ...scene, points: null, at: addedAt }));

    const found = await scope.find(scene.sprintId, scene.issueId);

    expect(found).toMatchObject({
      sprintId: scene.sprintId,
      issueId: scene.issueId,
      organizationId: scene.organizationId,
      addedAt,
      removedAt: null,
      committed: false,
      pointsAtAdd: null,
      outcome: null,
    });
  });

  it('counts the committed records of the sprint, removed ones too', async () => {
    const scene = await aScene();
    const other = await aScene();
    const at = new Date('2027-01-04T09:00:00Z');
    const record = async (
      of: typeof scene,
      number: number,
      fields: { committed: boolean; removedAt?: Date },
    ) =>
      prisma.sprintIssue.create({
        data: {
          sprintId: of.sprintId,
          issueId: await anIssueRow(prisma, of, number),
          organizationId: of.organizationId,
          addedAt: at,
          pointsAtAdd: null,
          ...fields,
        },
      });
    await record(scene, 2, { committed: true });
    await record(scene, 3, { committed: true, removedAt: at });
    await record(scene, 4, { committed: false });
    await record(other, 2, { committed: true });

    expect(await scope.countCommitted(scene.sprintId)).toBe(2);
  });

  it('appends log entries with the kind, the estimates, the author and the time', async () => {
    const scene = await aScene();
    const base = (occurredAt: string): SprintScopeChangeBase => ({
      id: newId(),
      organizationId: scene.organizationId,
      sprintId: scene.sprintId,
      issueId: scene.issueId,
      actorId: scene.actorId,
      occurredAt: new Date(occurredAt),
    });
    const added = IssueAddedToSprint.of(base('2027-01-06T10:00:00Z'), 5);
    const changed = IssueEstimateChangedInSprint.of(base('2027-01-07T10:00:00Z'), 5, null);
    const removed = IssueRemovedFromSprint.of(base('2027-01-08T10:00:00Z'), null);

    await scope.append(added);
    await scope.append(changed);
    await scope.append(removed);

    const rows = await prisma.sprintScopeChange.findMany({
      where: { sprintId: scene.sprintId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(rows.map((row) => [row.kind, row.pointsBefore, row.pointsAfter])).toEqual([
      ['added', null, 5],
      ['estimate_changed', 5, null],
      ['removed', null, null],
    ]);
    expect(rows[0]).toMatchObject({
      id: added.id,
      organizationId: scene.organizationId,
      issueId: scene.issueId,
      actorId: scene.actorId,
      occurredAt: new Date('2027-01-06T10:00:00Z'),
    });
  });

  it('deletes the log entries and the records together with the sprint', async () => {
    const scene = await aScene();
    await scope.save(
      SprintScopeItem.addAfterStart({ ...scene, points: 5, at: new Date('2027-01-06T10:00:00Z') }),
    );
    await scope.append(
      IssueAddedToSprint.of(
        {
          id: newId(),
          organizationId: scene.organizationId,
          sprintId: scene.sprintId,
          issueId: scene.issueId,
          actorId: scene.actorId,
          occurredAt: new Date('2027-01-06T10:00:00Z'),
        },
        5,
      ),
    );

    await prisma.sprint.delete({ where: { id: scene.sprintId } });

    expect(await prisma.sprintScopeChange.count({ where: { sprintId: scene.sprintId } })).toBe(0);
    expect(await prisma.sprintIssue.count({ where: { sprintId: scene.sprintId } })).toBe(0);
  });

  it('lists the log of the sprint from the newest entry to the oldest, ties by id', async () => {
    const scene = await aScene();
    const other = await aScene();
    const base = (of: typeof scene, id: string, occurredAt: string): SprintScopeChangeBase => ({
      id,
      organizationId: of.organizationId,
      sprintId: of.sprintId,
      issueId: of.issueId,
      actorId: of.actorId,
      occurredAt: new Date(occurredAt),
    });
    const [first, second, third] = [newId(), newId(), newId()];
    const removed = IssueRemovedFromSprint.of(base(scene, first, '2027-01-08T10:00:00Z'), 5);
    const added = IssueAddedToSprint.of(base(scene, second, '2027-01-06T10:00:00Z'), 3);
    const changed = IssueEstimateChangedInSprint.of(
      base(scene, third, '2027-01-06T10:00:00Z'),
      3,
      5,
    );
    await scope.append(added);
    await scope.append(removed);
    await scope.append(changed);
    await scope.append(IssueAddedToSprint.of(base(other, newId(), '2027-01-09T10:00:00Z'), 1));

    const changes = await scope.listChanges(scene.sprintId);

    expect(changes).toEqual([removed, changed, added]);
  });

  it('lists every record of the sprint, removed ones too, and none of other sprints', async () => {
    const scene = await aScene();
    const other = await aScene();
    const at = new Date('2027-01-04T09:00:00Z');
    const removedIssue = await anIssueRow(prisma, scene, 2);
    const record = (of: typeof scene, issueId: string, committed: boolean, removedAt?: Date) =>
      prisma.sprintIssue.create({
        data: {
          sprintId: of.sprintId,
          issueId,
          organizationId: of.organizationId,
          addedAt: at,
          pointsAtAdd: 3,
          committed,
          removedAt,
        },
      });
    await record(scene, scene.issueId, true);
    await record(scene, removedIssue, false, at);
    await record(other, other.issueId, true);

    const items = await scope.listItems(scene.sprintId);

    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ issueId: scene.issueId, committed: true, pointsAtAdd: 3 }),
        expect.objectContaining({ issueId: removedIssue, committed: false, removedAt: at }),
      ]),
    );
  });
});
