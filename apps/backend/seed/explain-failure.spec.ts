import { describe, expect, it } from 'vitest';
import { Prisma } from '../src/generated/prisma/client.js';
import { LocalDatabaseRequiredError } from './assert-local-development-database.js';
import { DemoConflictError } from './demo-conflict.error.js';
import { explainFailure } from './explain-failure.js';

/** An error as Prisma 7 with the pg adapter throws it. The kinds were seen on a real server. */
const prismaError = (code: string, message: string, kind?: string) =>
  new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '7.10.1',
    meta:
      kind === undefined
        ? {}
        : { driverAdapterError: { name: 'DriverAdapterError', cause: { kind } } },
  });

describe('explainFailure', () => {
  it.each([
    [
      'refused connection',
      prismaError('P1001', "Can't reach database server", 'DatabaseNotReachable'),
    ],
    ['silent port', prismaError('P1008', 'Operation has timed out', 'SocketTimeout')],
    [
      'silent port at the start of a transaction',
      prismaError(
        'P2028',
        'Transaction API error: Unable to start a transaction in the given time.',
      ),
    ],
    [
      'closed connection',
      prismaError('P1017', 'Server has closed the connection', 'ConnectionClosed'),
    ],
    [
      'refused connection of a raw query',
      prismaError('P2010', "Raw query failed. Can't reach database server", 'DatabaseNotReachable'),
    ],
  ])('names pnpm infra:up for a %s', (_case, error) => {
    const text = explainFailure(error);

    expect(text).toContain('pnpm infra:up');
    expect(text).toContain(error.message);
  });

  it.each([
    [
      'missing table',
      prismaError('P2021', 'The table `public.organizations` does not exist', 'TableDoesNotExist'),
    ],
    ['missing column', prismaError('P2022', 'The column does not exist', 'ColumnNotFound')],
    [
      'missing table of a raw query',
      prismaError('P2010', 'relation "organizations" does not exist', 'TableDoesNotExist'),
    ],
    [
      'missing database',
      prismaError('P1003', 'Database `takt` does not exist', 'DatabaseDoesNotExist'),
    ],
  ])('names the migration command for a %s', (_case, error) => {
    const text = explainFailure(error);

    expect(text).toContain('pnpm --filter @takt/backend db:migrate');
    expect(text).not.toContain('infra:up');
  });

  it.each([
    new LocalDatabaseRequiredError('Only the local database'),
    new DemoConflictError('The address "takt-demo" is taken'),
  ])('keeps the message of its own refusal as it is: $name', (error) => {
    expect(explainFailure(error)).toBe(error.message);
  });

  it('gives the reason of any other failure', () => {
    expect(explainFailure(new Error('boom'))).toContain('boom');
    expect(explainFailure('plain text')).toBe('plain text');
  });
});
