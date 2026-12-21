import { describe, expect, it } from 'vitest';
import { SprintNotPlannedError } from './issues.errors.js';
import { assertSprintMoveAllowed } from './sprint-move-policy.js';

const planned = (id: string) => ({ id, status: 'planned' });
const active = (id: string) => ({ id, status: 'active' });
const completed = (id: string) => ({ id, status: 'completed' });

describe('Sprint move policy', () => {
  it('allows a move from the backlog to a planned sprint', () => {
    expect(() => assertSprintMoveAllowed({ from: null, to: planned('s1') })).not.toThrow();
  });

  it('allows a move from a planned sprint to the backlog', () => {
    expect(() => assertSprintMoveAllowed({ from: planned('s1'), to: null })).not.toThrow();
  });

  it('allows a move between planned sprints', () => {
    expect(() => assertSprintMoveAllowed({ from: planned('s1'), to: planned('s2') })).not.toThrow();
  });

  it('does not move an issue from the backlog into the active sprint', () => {
    expect(() => assertSprintMoveAllowed({ from: null, to: active('s1') })).toThrow(
      SprintNotPlannedError,
    );
  });

  it('does not move an issue from the active sprint to the backlog', () => {
    expect(() => assertSprintMoveAllowed({ from: active('s1'), to: null })).toThrow(
      SprintNotPlannedError,
    );
  });

  it('does not move an issue from the active sprint to a planned sprint', () => {
    expect(() => assertSprintMoveAllowed({ from: active('s1'), to: planned('s2') })).toThrow(
      SprintNotPlannedError,
    );
  });

  it('allows an issue to be reordered inside the active sprint', () => {
    expect(() => assertSprintMoveAllowed({ from: active('s1'), to: active('s1') })).not.toThrow();
  });

  it('does not move an issue into a completed sprint', () => {
    expect(() => assertSprintMoveAllowed({ from: null, to: completed('s1') })).toThrow(
      SprintNotPlannedError,
    );
  });
});
