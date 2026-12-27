import type { SprintErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import { PulseSprintNotActiveError, PulseSprintNotFoundError } from '../domain/pulse.errors.js';

type PulseErrorMapping = DomainErrorMapping & { code?: SprintErrorCode };

/** HTTP status and `code` of the domain errors of the pulse context. */
export const PULSE_ERROR_MAPPINGS: readonly PulseErrorMapping[] = [
  { error: PulseSprintNotFoundError, statusCode: 404, code: 'SPRINT_NOT_FOUND' },
  { error: PulseSprintNotActiveError, statusCode: 409, code: 'SPRINT_NOT_ACTIVE' },
];
