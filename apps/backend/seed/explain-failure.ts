import { Prisma } from '../src/generated/prisma/client.js';
import { LocalDatabaseRequiredError } from './assert-local-development-database.js';
import { DemoConflictError } from './demo-conflict.error.js';

// P2028 is what Prisma says when the port takes no answer and the first step is a transaction.
const UNREACHABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2028']);
const UNREACHABLE_KINDS = new Set(['DatabaseNotReachable', 'SocketTimeout', 'ConnectionClosed']);
const NOT_MIGRATED_CODES = new Set(['P1003', 'P2021', 'P2022']);
const NOT_MIGRATED_KINDS = new Set(['DatabaseDoesNotExist', 'TableDoesNotExist', 'ColumnNotFound']);

/** @returns the text that the seed command prints when it fails */
export function explainFailure(error: unknown): string {
  if (error instanceof LocalDatabaseRequiredError || error instanceof DemoConflictError) {
    return error.message;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // A raw query has its own code, so the kind of the driver error is checked too.
    const kind = driverErrorKind(error) ?? '';
    if (UNREACHABLE_CODES.has(error.code) || UNREACHABLE_KINDS.has(kind)) {
      return `The database does not answer. Start it with: pnpm infra:up\n${error.message}`;
    }
    if (NOT_MIGRATED_CODES.has(error.code) || NOT_MIGRATED_KINDS.has(kind)) {
      return `The database has no up-to-date Takt tables. Apply the migrations with: pnpm --filter @takt/backend db:migrate\n${error.message}`;
    }
  }

  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

function driverErrorKind(error: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = error.meta as { driverAdapterError?: { cause?: { kind?: string } } } | undefined;
  return meta?.driverAdapterError?.cause?.kind;
}
