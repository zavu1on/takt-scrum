import { expect, vi } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';

/**
 * Holds the transaction that next calls the method, right after the call, until another
 * transaction waits for one of its locks. So the two really overlap, in a known order.
 */
export function holdUntilBlocking<T extends object>(
  prisma: PrismaService,
  target: T,
  method: keyof T & string,
) {
  const methods = target as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const original = methods[method]!.bind(target);
  let arrive!: () => void;
  const reached = new Promise<void>((resolve) => (arrive = resolve));
  const hold = { reached, blockedOther: false, restore: () => {} };
  const spy = vi.spyOn(methods, method).mockImplementationOnce(async (...args) => {
    const result = await original(...args);
    const [{ pid }] = (await prisma.db.$queryRaw`SELECT pg_backend_pid() AS pid`) as [
      { pid: number },
    ];
    arrive();
    // Stops before the transaction timeout of Prisma, which is 5 seconds.
    for (let attempt = 0; attempt < 150 && !hold.blockedOther; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      // Read outside the transaction, which would keep one snapshot of the activity view.
      const waiting = await prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`;
      hold.blockedOther = waiting.length > 0;
    }
    return result;
  });
  hold.restore = () => spy.mockRestore();
  return hold;
}

export const settle = async (...runs: Promise<unknown>[]) => {
  const results = await Promise.allSettled(runs);
  return results.map((result) => (result.status === 'fulfilled' ? null : result.reason));
};

export const expectNoDeadlock = (errors: unknown[]) => {
  for (const error of errors) {
    expect(String(error)).not.toMatch(/deadlock|40P01/i);
    if (error !== null) expect((error as { code?: unknown }).code).toBeUndefined();
  }
};
