import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { Label } from '../domain/label.js';
import { LabelNameTakenError } from '../domain/issues.errors.js';
import { PrismaLabelRepository } from './prisma-label.repository.js';

describe('PrismaLabelRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let labels: PrismaLabelRepository;

  const aProject = async (key: string, organizationId?: string) => {
    let orgId = organizationId;
    if (orgId === undefined) {
      orgId = newId();
      await prisma.organization.create({
        data: {
          id: orgId,
          name: 'Acme',
          slug: `acme-${orgId.slice(-12)}`,
          timezone: 'UTC',
          workingDays: 31,
        },
      });
    }
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId: orgId, name: key, key, defaultSprintDays: 14 },
    });
    return { organizationId: orgId, projectId };
  };

  const create = async (
    project: { organizationId: string; projectId: string },
    name: string,
    existingCount = 0,
  ) => {
    const label = Label.create({ id: newId(), ...project, name, existingCount });
    await labels.add(label);
    return label;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    labels = new PrismaLabelRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists the labels of a project by name without regard to case', async () => {
    const project = await aProject('TKT');
    await create(project, 'срочно');
    await create(project, 'Backend');

    const listed = await labels.listInProject(project.projectId);

    expect(listed.map((label) => label.name.value)).toEqual(['Backend', 'срочно']);
    expect(listed[0]!.color).toBe('violet');
  });

  it('refuses a second label with the same name in a project', async () => {
    const project = await aProject('TKT');
    await create(project, 'Backend');

    await expect(create(project, 'backend')).rejects.toBeInstanceOf(LabelNameTakenError);
  });

  it('accepts the same name in another project', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB', tkt.organizationId);
    await create(tkt, 'backend');

    await expect(create(web, 'backend')).resolves.toBeDefined();
  });

  it('counts only the labels of its own project', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB', tkt.organizationId);
    const first = await create(tkt, 'one');
    const second = await create(tkt, 'two');
    const foreign = await create(web, 'three');

    expect(await labels.countAll(tkt.projectId)).toBe(2);
    const idsOf = async (ids: string[]) =>
      (await labels.findInProject(tkt.projectId, ids)).map((label) => label.id).toSorted();
    expect(await idsOf([first.id, second.id])).toEqual([first.id, second.id].toSorted());
    expect(await idsOf([first.id, foreign.id])).toEqual([first.id]);
    expect(await idsOf([])).toEqual([]);
  });
});
