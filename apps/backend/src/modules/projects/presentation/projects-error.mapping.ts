import type { ProjectErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  InvalidProjectDescriptionError,
  InvalidProjectKeyError,
  InvalidProjectNameError,
  InvalidSprintLengthError,
  ProjectCreationForbiddenError,
  ProjectKeyTakenError,
  ProjectNotFoundError,
} from '../domain/projects.errors.js';

type ProjectErrorMapping = DomainErrorMapping & { code?: ProjectErrorCode };

/** HTTP status and `code` of the domain errors of the projects context. */
export const PROJECT_ERROR_MAPPINGS: readonly ProjectErrorMapping[] = [
  { error: InvalidProjectKeyError, statusCode: 400, code: 'INVALID_PROJECT_KEY' },
  { error: InvalidProjectNameError, statusCode: 400 },
  { error: InvalidProjectDescriptionError, statusCode: 400 },
  { error: InvalidSprintLengthError, statusCode: 400 },
  { error: ProjectKeyTakenError, statusCode: 409, code: 'PROJECT_KEY_TAKEN' },
  { error: ProjectNotFoundError, statusCode: 404, code: 'PROJECT_NOT_FOUND' },
  { error: ProjectCreationForbiddenError, statusCode: 403, code: 'PROJECT_CREATION_FORBIDDEN' },
];
