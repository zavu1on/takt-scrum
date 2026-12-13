import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { newId } from '../shared/domain/id.js';
import { PrismaUnitOfWork } from './prisma-unit-of-work.js';
import { PrismaService } from './prisma.service.js';

describe('PrismaUnitOfWork', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let unitOfWork: PrismaUnitOfWork;

  const createUser = (id: string, email: string) =>
    prisma.db.user.create({ data: { id, email, name: 'Анна', timezone: 'UTC' } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    unitOfWork = new PrismaUnitOfWork(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps both writes when the work succeeds', async () => {
    const [first, second] = [newId(), newId()];

    await unitOfWork.run(async () => {
      await createUser(first, uniqueEmail());
      await createUser(second, uniqueEmail());
    });

    expect(await prisma.user.count({ where: { id: { in: [first, second] } } })).toBe(2);
  });

  it('rolls both writes back when the work fails', async () => {
    const [first, second] = [newId(), newId()];

    await expect(
      unitOfWork.run(async () => {
        await createUser(first, uniqueEmail());
        await createUser(second, uniqueEmail());
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await prisma.user.count({ where: { id: { in: [first, second] } } })).toBe(0);
  });

  it('returns the result of the work', async () => {
    await expect(unitOfWork.run(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it('joins a nested run to the outer transaction', async () => {
    const [first, second] = [newId(), newId()];

    await expect(
      unitOfWork.run(async () => {
        await createUser(first, uniqueEmail());
        await unitOfWork.run(() => createUser(second, uniqueEmail()));
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await prisma.user.count({ where: { id: { in: [first, second] } } })).toBe(0);
  });
});
