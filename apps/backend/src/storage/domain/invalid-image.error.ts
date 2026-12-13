import { DomainError } from '../../shared/domain/domain-error.js';

/** The input is not a JPEG, PNG or WebP image that can be processed. */
export class InvalidImageError extends DomainError {}
