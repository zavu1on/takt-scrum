import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not load env files on its own; mirror the app: .env.<NODE_ENV>, development by default.
const envFile = `.env.${process.env.NODE_ENV ?? 'development'}`;
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` must work on a fresh clone without an env file, so no env() here (it throws when unset).
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
