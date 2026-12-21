import { describe, expect, it } from 'vitest';
import { SprintNotPlannedError } from './issues.errors.js';
import { SprintMove, type SprintRef } from './sprint-move.js';

const sprint = (id: string, status: string): SprintRef => ({ id, name: `Sprint ${id}`, status });
const planned = (id: string) => sprint(id, 'planned');
const active = (id: string) => sprint(id, 'active');
const completed = (id: string) => sprint(id, 'completed');

describe('Sprint move', () => {
  describe('assertAllowed', () => {
    it('does not move an issue into a completed sprint', () => {
      expect(() => SprintMove.between(null, completed('s1')).assertAllowed()).toThrow(
        SprintNotPlannedError,
      );
    });

    it('does not move an issue from a planned sprint into a completed sprint', () => {
      expect(() => SprintMove.between(planned('s1'), completed('s2')).assertAllowed()).toThrow(
        SprintNotPlannedError,
      );
    });

    it.each([
      ['from the backlog to a planned sprint', null, planned('s1')],
      ['from a planned sprint to the backlog', planned('s1'), null],
      ['between planned sprints', planned('s1'), planned('s2')],
      ['from the backlog into the active sprint', null, active('s1')],
      ['from the active sprint to the backlog', active('s1'), null],
      ['from a planned sprint into the active sprint', planned('s2'), active('s1')],
      ['from the active sprint to a planned sprint', active('s1'), planned('s2')],
      ['inside the active sprint', active('s1'), active('s1')],
    ])('allows a move %s', (_name, from, to) => {
      expect(() => SprintMove.between(from, to).assertAllowed()).not.toThrow();
    });
  });

  describe('entering the active sprint', () => {
    it('reports the active target when the issue comes from the backlog', () => {
      const move = SprintMove.between(null, active('s1'));
      expect(move.enteredActiveSprint()).toEqual(active('s1'));
      expect(move.leftActiveSprint()).toBeNull();
    });

    it('reports the active target when the issue comes from a planned sprint', () => {
      const move = SprintMove.between(planned('s2'), active('s1'));
      expect(move.enteredActiveSprint()).toEqual(active('s1'));
      expect(move.leftActiveSprint()).toBeNull();
    });
  });

  describe('leaving the active sprint', () => {
    it('reports the current sprint when the issue goes to the backlog', () => {
      const move = SprintMove.between(active('s1'), null);
      expect(move.leftActiveSprint()).toEqual(active('s1'));
      expect(move.enteredActiveSprint()).toBeNull();
    });

    it('reports the current sprint when the issue goes to a planned sprint', () => {
      const move = SprintMove.between(active('s1'), planned('s2'));
      expect(move.leftActiveSprint()).toEqual(active('s1'));
      expect(move.enteredActiveSprint()).toBeNull();
    });
  });

  describe('moves that do not change the scope of the active sprint', () => {
    it('reports neither when the issue is reordered inside the active sprint', () => {
      const move = SprintMove.between(active('s1'), active('s1'));
      expect(move.leftActiveSprint()).toBeNull();
      expect(move.enteredActiveSprint()).toBeNull();
    });

    it('reports neither when the issue moves between the backlog and a planned sprint', () => {
      const move = SprintMove.between(null, planned('s1'));
      expect(move.leftActiveSprint()).toBeNull();
      expect(move.enteredActiveSprint()).toBeNull();
    });
  });
});
