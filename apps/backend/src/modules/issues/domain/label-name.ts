import { InvalidLabelNameError } from './issues.errors.js';

const NAME_MAX = 30;

/** Name of a label: trimmed, 1 to 30 characters. The key is the lower case name. */
export class LabelName {
  private constructor(
    readonly value: string,
    readonly key: string,
  ) {}

  /** @throws InvalidLabelNameError when the trimmed name is empty or too long */
  static of(raw: string): LabelName {
    const value = raw.trim();
    if (value.length < 1 || value.length > NAME_MAX) {
      throw new InvalidLabelNameError('Label name must be 1 to 30 characters');
    }
    return new LabelName(value, value.toLowerCase());
  }

  /** Wraps a stored name without checks. */
  static restore(value: string): LabelName {
    return new LabelName(value, value.toLowerCase());
  }
}
