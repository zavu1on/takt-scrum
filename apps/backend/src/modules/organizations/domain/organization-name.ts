import { InvalidOrganizationNameError } from './organizations.errors.js';

const NAME_MIN = 2;
const NAME_MAX = 64;

/** Display name of an organization: trimmed, 2 to 64 characters. */
export class OrganizationName {
  private constructor(readonly value: string) {}

  /** @throws InvalidOrganizationNameError when the trimmed name is too short or too long */
  static create(input: string): OrganizationName {
    const value = input.trim();
    if (value.length < NAME_MIN || value.length > NAME_MAX) {
      throw new InvalidOrganizationNameError('Organization name must be 2 to 64 characters');
    }
    return new OrganizationName(value);
  }

  /** Wraps a stored name without checks. */
  static restore(value: string): OrganizationName {
    return new OrganizationName(value);
  }
}
