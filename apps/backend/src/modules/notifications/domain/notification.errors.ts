import { DomainError } from '../../../shared/domain/domain-error.js';

/** There is no such notification of the user in the organization. */
export class NotificationNotFoundError extends DomainError {}
