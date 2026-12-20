import { describe, expect, it } from 'vitest';
import { ProjectUserState } from './project-user-state.js';

const T1 = new Date('2026-12-01T09:00:00Z');
const T2 = new Date('2026-12-02T09:00:00Z');

describe('ProjectUserState', () => {
  it('starts with no marks', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    expect(state.favoritedAt).toBeNull();
    expect(state.lastOpenedAt).toBeNull();
  });

  it('marks the project as favorite', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.markFavorite(T1);
    expect(state.favoritedAt).toBe(T1);
    expect(state.isFavorite).toBe(true);
  });

  it('removes the favorite mark', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.markFavorite(T1);
    state.unmarkFavorite();
    expect(state.favoritedAt).toBeNull();
    expect(state.isFavorite).toBe(false);
  });

  it('keeps the original time when the project is marked again', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.markFavorite(T1);
    state.markFavorite(T2);
    expect(state.favoritedAt).toBe(T1);
  });

  it('does nothing when a missing mark is removed', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.unmarkFavorite();
    expect(state.favoritedAt).toBeNull();
  });

  it('overwrites the opening time on every opening', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.recordOpening(T1);
    state.recordOpening(T2);
    expect(state.lastOpenedAt).toBe(T2);
  });

  it('keeps the favorite mark when the project is opened', () => {
    const state = ProjectUserState.initial('project-1', 'membership-1');
    state.markFavorite(T1);
    state.recordOpening(T2);
    expect(state.favoritedAt).toBe(T1);
  });
});
