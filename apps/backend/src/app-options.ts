import type { NestApplicationOptions } from '@nestjs/common';

/**
 * Options for creating the app, shared by main.ts and tests.
 * The body parser is off because Better Auth needs the raw request body;
 * `configureApp` adds the JSON parser for the other routes.
 */
export const APP_OPTIONS = { bodyParser: false, bufferLogs: true } satisfies NestApplicationOptions;
