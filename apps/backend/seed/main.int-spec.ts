import { execFile } from 'node:child_process';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);
const backend = fileURLToPath(new URL('..', import.meta.url));

describe('seed:demo', () => {
  let emptyDirectory: string;
  let connections = 0;
  // Stands for a database. It hangs up at once, so a command that does connect fails fast.
  const listener = createServer((socket) => {
    connections += 1;
    socket.destroy();
  });

  beforeAll(async () => {
    // The same build as the `seed:demo` script.
    await run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.seed.json'], { cwd: backend });
    emptyDirectory = await mkdtemp(join(tmpdir(), 'takt-seed-'));
    await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  });

  afterAll(async () => {
    await new Promise((resolve) => listener.close(resolve));
    await rmdir(emptyDirectory);
  });

  it('refuses a database address before it connects and exits with an error', async () => {
    const { port } = listener.address() as AddressInfo;

    const command = run(process.execPath, [join(backend, 'seed/dist/seed/main.js')], {
      // No `.env` file is here, so the command sees only the variables below.
      cwd: emptyDirectory,
      env: {
        NODE_ENV: 'development',
        // The driver takes the host from the parameter, so without the check it reaches the listener.
        DATABASE_URL: `postgresql://takt:takt@localhost:${port}/takt?host=127.0.0.1`,
        BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-test',
      },
      timeout: 30_000,
      killSignal: 'SIGKILL',
    });

    await expect(command).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('works only with the local development database'),
    });
    expect(connections).toBe(0);
  }, 60_000);
});
