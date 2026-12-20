import { inject } from 'vitest';

process.env.DATABASE_URL = inject('databaseUrl');
process.env.LOG_LEVEL = 'silent';
process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-test';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.THROTTLE_LIMIT = '10000';
process.env.GITHUB_CLIENT_ID = 'test-github-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-github-client-secret';
