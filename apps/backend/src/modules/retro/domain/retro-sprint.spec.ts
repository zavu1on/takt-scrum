import { describe, expect, it } from 'vitest';
import { RetroSprint } from './retro-sprint.js';
import { RetroSprintNotCompletedError } from './retro.errors.js';

const aSprint = ({ isCompleted = true } = {}) =>
  new RetroSprint('sprint-1', 1, 'Спринт 1', isCompleted);

describe('RetroSprint', () => {
  it('opens the retro of a completed sprint', () => {
    expect(() => aSprint({ isCompleted: true }).assertCompleted()).not.toThrow();
  });

  it('does not open the retro of a sprint that is not completed', () => {
    expect(() => aSprint({ isCompleted: false }).assertCompleted()).toThrow(
      RetroSprintNotCompletedError,
    );
  });
});
