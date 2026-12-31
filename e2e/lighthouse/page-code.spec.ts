// Only the build drops modules that a page does not use, so this is not a test of the dev server.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const assets = new URL('../../apps/frontend/dist/assets/', import.meta.url);

test('the sign-in page loads neither the board nor the text editor', async ({ page }) => {
  const scripts = readdirSync(assets).filter((file) => file.endsWith('.js'));
  const board = scripts.filter((file) => /^project-board-[\w-]+\.js$/.test(file));
  // The editor has no file name of its own, so it is found by the library that it is built on.
  const editor = scripts.filter((file) =>
    readFileSync(new URL(file, assets), 'utf8').includes('ProseMirror'),
  );
  // A renamed file must not make this test pass without checking anything.
  expect(board, 'the build has no file of the board').not.toHaveLength(0);
  expect(editor, 'the build has no file of the editor').not.toHaveLength(0);
  const requested: string[] = [];
  page.on('request', (request) =>
    requested.push(new URL(request.url()).pathname.split('/').at(-1)!),
  );

  await page.goto('http://localhost:3000/login');
  await expect(page.getByRole('button', { name: /^(Войти|Sign in)$/ })).toBeVisible();

  expect(requested.some((file) => /^login-[\w-]+\.js$/.test(file))).toBe(true);
  expect(requested.filter((file) => [...board, ...editor].includes(file))).toEqual([]);
});
