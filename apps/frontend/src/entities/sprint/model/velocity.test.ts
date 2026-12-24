import { displayVelocity, isSprintOverloaded } from './velocity';

describe('displayVelocity', () => {
  it('rounds 62/3 to 21', () => {
    expect(displayVelocity(62 / 3)).toBe(21);
  });

  it('returns null when there is no velocity', () => {
    expect(displayVelocity(null)).toBeNull();
  });
});

describe('isSprintOverloaded', () => {
  it('warns at 24 SP with velocity 20', () => {
    expect(isSprintOverloaded(24, 20)).toBe(true);
  });

  it('does not warn at 23 SP with velocity 20', () => {
    expect(isSprintOverloaded(23, 20)).toBe(false);
  });

  it('does not warn for velocity 0 and an empty sprint', () => {
    expect(isSprintOverloaded(0, 0)).toBe(false);
  });

  it('does not warn without velocity', () => {
    expect(isSprintOverloaded(100, null)).toBe(false);
  });
});
