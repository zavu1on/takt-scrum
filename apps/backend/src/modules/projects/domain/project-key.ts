import { InvalidProjectKeyError } from './projects.errors.js';

const KEY_PATTERN = /^[A-Z]{2,6}$/;
const MAX_LENGTH = 6;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Short identifier of a project inside an organization: 2 to 6 uppercase Latin letters. */
export class ProjectKey {
  private constructor(readonly value: string) {}

  /** @throws InvalidProjectKeyError when the key breaks the format */
  static create(input: string): ProjectKey {
    if (!KEY_PATTERN.test(input)) {
      throw new InvalidProjectKeyError('Project key must be 2 to 6 uppercase letters A-Z');
    }
    return new ProjectKey(input);
  }

  /** Wraps a stored key without checks. */
  static restore(value: string): ProjectKey {
    return new ProjectKey(value);
  }

  /**
   * First free variant of the key: one letter appended, or the last letter replaced
   * when the key already has six letters.
   * @param taken keys that are already used in the organization
   * @returns the free key, or null when all variants are taken
   */
  suggestNext(taken: ReadonlySet<string>): ProjectKey | null {
    const base = this.value.length < MAX_LENGTH ? this.value : this.value.slice(0, MAX_LENGTH - 1);
    for (const letter of LETTERS) {
      const candidate = base + letter;
      if (candidate !== this.value && !taken.has(candidate)) return new ProjectKey(candidate);
    }
    return null;
  }
}
