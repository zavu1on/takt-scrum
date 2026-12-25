import { DomainError } from '../../../shared/domain/domain-error.js';

/** The project has no such sprint. */
export class PulseSprintNotFoundError extends DomainError {}

/** The sprint is planned or completed, so it has no Pulse. */
export class PulseSprintNotActiveError extends DomainError {}
