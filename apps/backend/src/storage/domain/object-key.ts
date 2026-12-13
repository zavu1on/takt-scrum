import { DomainError } from '../../shared/domain/domain-error.js';

/** A storage key is not a safe relative path. */
export class InvalidObjectKeyError extends DomainError {}

const MAX_LENGTH = 512;
const SEGMENT = /^[a-z0-9._-]+$/;

/** Relative path of an object in the bucket. Each consumer owns a prefix, for example `avatars/`. */
export class ObjectKey {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  /** @throws InvalidObjectKeyError when the key is empty, too long, absolute, has `.` or `..` segments or characters outside `[a-z0-9._-]`. */
  static of(value: string): ObjectKey {
    if (value.length === 0 || value.length > MAX_LENGTH) {
      throw new InvalidObjectKeyError(`Object key must be 1 to ${MAX_LENGTH} characters long`);
    }
    for (const segment of value.split('/')) {
      if (segment === '.' || segment === '..' || !SEGMENT.test(segment)) {
        throw new InvalidObjectKeyError('Object key has an invalid segment');
      }
    }
    return new ObjectKey(value);
  }

  toString(): string {
    return this.value;
  }
}
