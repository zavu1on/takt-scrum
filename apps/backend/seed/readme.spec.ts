import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_PASSWORD, DEMO_USERS } from './demo-identity.js';

const root = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');

describe('README', () => {
  const readme = root('README.md');

  it('names the command that loads the demo, after the step with the migrations', () => {
    const command = 'pnpm seed:demo';

    expect(JSON.parse(root('package.json')).scripts['seed:demo']).toBeDefined();
    // Without this check a missing step gives -1, and the order check still passes.
    expect(readme).toContain('db:migrate');
    expect(readme.indexOf(command)).toBeGreaterThan(readme.indexOf('db:migrate'));
  });

  it('gives the email of every demo user and the password that sign-in accepts', () => {
    for (const user of DEMO_USERS) {
      expect(readme).toContain(`\`${user.email}\``);
    }
    expect(readme).toContain(`Пароль у всех: \`${DEMO_PASSWORD}\``);
  });

  it('warns that the password is public and that a repeated run loses the changes', () => {
    expect(readme).toContain('Пароль публичный и годится только для локальной базы');
    expect(readme).toContain('Повторный запуск без вопросов пересоздаёт «Takt Demo»');
    expect(readme).toContain('все изменения внутри этой организации пропадают');
  });
});
