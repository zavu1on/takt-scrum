import { InvalidSlugError } from './organizations.errors.js';

const SLUG_MIN = 3;
const SLUG_MAX = 40;
const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Unique address part of an organization. */
export class Slug {
  private constructor(readonly value: string) {}

  /** @throws InvalidSlugError when the format is broken */
  static create(value: string): Slug {
    if (value.length < SLUG_MIN || value.length > SLUG_MAX || !SLUG_FORMAT.test(value)) {
      throw new InvalidSlugError(
        `Slug must be 3 to 40 lowercase letters, digits and single hyphens: ${value}`,
      );
    }
    return new Slug(value);
  }

  /** Wraps a stored slug without checks. */
  static restore(value: string): Slug {
    return new Slug(value);
  }

  /**
   * @param taken slugs that are already used
   * @returns the first free slug with the suffix `-2`, `-3` and so on
   */
  suggestNext(taken: Iterable<string>): Slug {
    const used = new Set(taken);
    for (let n = 2; ; n++) {
      const suffix = `-${n}`;
      // A hyphen at the cut would break the format, so it is trimmed.
      const base = this.value.slice(0, SLUG_MAX - suffix.length).replace(/-+$/, '');
      const candidate = `${base}${suffix}`;
      if (!used.has(candidate)) return new Slug(candidate);
    }
  }
}
