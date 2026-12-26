import { Logger, type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { newId } from '../shared/domain/id.js';
import { PrismaUnitOfWork } from './prisma-unit-of-work.js';
import { PrismaService } from './prisma.service.js';

describe('PrismaUnitOfWork', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let unitOfWork: PrismaUnitOfWork;
  /** The client that `PrismaService.db` gives outside of any transaction. */
  let outsideClient: PrismaService['db'];

  const createUser = (id: string, email: string) =>
    prisma.db.user.create({ data: { id, email, name: 'Анна', timezone: 'UTC' } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    unitOfWork = new PrismaUnitOfWork(prisma);
    outsideClient = prisma.db;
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

  describe('afterCommit', () => {
    it('runs the work once the outermost transaction is committed, outside its context', async () => {
      const id = newId();
      const seen: { inside: boolean; users: number }[] = [];

      await unitOfWork.run(async () => {
        await unitOfWork.run(async () => {
          await createUser(id, uniqueEmail());
          await unitOfWork.afterCommit('key', async () => {
            seen.push({
              inside: prisma.db !== outsideClient,
              users: await prisma.db.user.count({ where: { id } }),
            });
          });
        });
        expect(seen).toEqual([]);
      });

      expect(seen).toEqual([{ inside: false, users: 1 }]);
    });

    it('does not run the work of a transaction that rolls back', async () => {
      const work = vi.fn<() => Promise<void>>().mockResolvedValue();

      await expect(
        unitOfWork.run(async () => {
          await unitOfWork.afterCommit('key', work);
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      await unitOfWork.run(() => Promise.resolve());

      expect(work).not.toHaveBeenCalled();
    });

    it('runs one work for each key of a transaction', async () => {
      const runs: string[] = [];
      const work = (name: string) => () => Promise.resolve(void runs.push(name));

      await unitOfWork.run(async () => {
        await unitOfWork.afterCommit('pulse:a', work('a'));
        await unitOfWork.afterCommit('pulse:b', work('b'));
        await unitOfWork.afterCommit('pulse:a', work('a again'));
      });
      await unitOfWork.run(() => unitOfWork.afterCommit('pulse:a', work('next transaction')));

      expect(runs).toEqual(['a', 'b', 'next transaction']);
    });

    it('runs the work at once outside of a transaction', async () => {
      const work = vi.fn<() => Promise<void>>().mockResolvedValue();

      await unitOfWork.afterCommit('key', work);

      expect(work).toHaveBeenCalledOnce();
    });

    it.each([
      [
        'inside a transaction',
        (work: () => Promise<void>) =>
          unitOfWork.run(async () => {
            await unitOfWork.afterCommit('pulse:a', work);
            await unitOfWork.afterCommit('pulse:b', work);
            return undefined;
          }),
      ],
      [
        'outside of a transaction',
        async (work: () => Promise<void>) => {
          await unitOfWork.afterCommit('pulse:a', work);
          await unitOfWork.afterCommit('pulse:b', work);
        },
      ],
    ])('logs the error of a work with its key and goes on, %s', async (_name, scenario) => {
      const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const work = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('queue is down'));

      await expect(scenario(work)).resolves.toBeUndefined();

      expect(work).toHaveBeenCalledTimes(2);
      expect(logged.mock.calls.map(([message]) => message)).toEqual([
        'Work after commit failed: pulse:a',
        'Work after commit failed: pulse:b',
      ]);
      logged.mockRestore();
    });
  });
});
