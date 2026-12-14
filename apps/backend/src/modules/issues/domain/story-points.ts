import { InvalidStoryPointsError } from './issues.errors.js';

/** Estimate of an issue in story points, one value of the scale. */
export class StoryPoints {
  static readonly SCALE: readonly number[] = [1, 2, 3, 5, 8, 13, 21];

  private constructor(readonly value: number) {}

  /** @throws InvalidStoryPointsError when the value is not on the scale */
  static of(value: number): StoryPoints {
    if (!StoryPoints.SCALE.includes(value)) {
      throw new InvalidStoryPointsError('Story points must be 1, 2, 3, 5, 8, 13 or 21');
    }
    return new StoryPoints(value);
  }

  /** Wraps a stored estimate without checks. */
  static restore(value: number): StoryPoints {
    return new StoryPoints(value);
  }

  equals(other: StoryPoints): boolean {
    return this.value === other.value;
  }
}
