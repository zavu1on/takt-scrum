import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../fixtures';
import { OLEG } from './account';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
// The command builds the seed and writes the whole history: about 15 s on a free machine.
const COMMAND_TIMEOUT_MS = 170_000;

/** Runs `pnpm seed:demo` and returns its exit code with everything it printed. */
function seedDemo(): Promise<{ code: number | string; output: string }> {
  return new Promise((resolve) => {
    execFile(
      'pnpm',
      ['seed:demo'],
      {
        cwd: repoRoot,
        // The command refuses any other environment, and Playwright may inherit one.
        env: { ...process.env, NODE_ENV: 'development' },
        timeout: COMMAND_TIMEOUT_MS,
      },
      (error, stdout, stderr) => {
        // A killed process has no exit code.
        const code = error ? (error.code ?? error.signal ?? 'unknown') : 0;
        resolve({ code, output: `${stdout}\n${stderr}` });
      },
    );
  });
}

test('pnpm seed:demo loads the demo and tells how to sign in', async () => {
  test.setTimeout(COMMAND_TIMEOUT_MS + 10_000);

  const { code, output } = await seedDemo();

  expect(code, output).toBe(0);
  expect(output).toContain('http://localhost:3000');
  expect(output).toContain(OLEG.email);
  expect(output).toContain(OLEG.password);
});
