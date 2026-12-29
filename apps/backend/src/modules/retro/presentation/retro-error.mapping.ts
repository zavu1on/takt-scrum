import type { RetroErrorCode, SprintErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  InvalidRetroCardTextError,
  RetroCardLimitReachedError,
  RetroCardNotAuthorError,
  RetroCardNotFoundError,
  RetroSprintNotCompletedError,
  RetroSprintNotFoundError,
} from '../domain/retro.errors.js';

type RetroErrorMapping = DomainErrorMapping & { code?: RetroErrorCode | SprintErrorCode };

/** HTTP status and `code` of the domain errors of the retro context. */
export const RETRO_ERROR_MAPPINGS: readonly RetroErrorMapping[] = [
  { error: InvalidRetroCardTextError, statusCode: 400 },
  { error: RetroSprintNotFoundError, statusCode: 404, code: 'SPRINT_NOT_FOUND' },
  { error: RetroSprintNotCompletedError, statusCode: 409, code: 'SPRINT_NOT_COMPLETED' },
  { error: RetroCardNotFoundError, statusCode: 404, code: 'RETRO_CARD_NOT_FOUND' },
  { error: RetroCardNotAuthorError, statusCode: 403, code: 'RETRO_CARD_NOT_AUTHOR' },
  { error: RetroCardLimitReachedError, statusCode: 409, code: 'RETRO_CARD_LIMIT_REACHED' },
];
