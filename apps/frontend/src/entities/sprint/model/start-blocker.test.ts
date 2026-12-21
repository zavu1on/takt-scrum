import type { BacklogResponse } from '@takt/contracts';
import { makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { isActiveSprintSection, plannedSprintSections, sprintStartBlocker } from './start-blocker';

const backlogSection: BacklogResponse['sections'][number] = { kind: 'backlog', issues: [] };
const backlogOf = (sections: BacklogResponse['sections']): BacklogResponse => ({
  sections,
  velocity: null,
});

describe('sprintStartBlocker', () => {
  it('reports an active sprint in the project', () => {
    const active = makeSprintSection(makeSprint({ status: 'active' }), [makeIssue()]);
    const planned = makeSprintSection(makeSprint(), [makeIssue()]);
    const backlog = backlogOf([active, planned, backlogSection]);
    expect(sprintStartBlocker(planned, backlog)).toBe('activeSprintExists');
  });

  it('reports an empty sprint', () => {
    const planned = makeSprintSection(makeSprint());
    expect(sprintStartBlocker(planned, backlogOf([planned, backlogSection]))).toBe('noIssues');
  });

  it('gives the active sprint priority over the empty sprint', () => {
    const active = makeSprintSection(makeSprint({ status: 'active' }), [makeIssue()]);
    const planned = makeSprintSection(makeSprint());
    const backlog = backlogOf([active, planned, backlogSection]);
    expect(sprintStartBlocker(planned, backlog)).toBe('activeSprintExists');
  });

  it('returns null for a sprint with issues and no active sprint', () => {
    const planned = makeSprintSection(makeSprint(), [makeIssue()]);
    expect(sprintStartBlocker(planned, backlogOf([planned, backlogSection]))).toBeNull();
  });
});

describe('isActiveSprintSection and plannedSprintSections', () => {
  it('tell the active section from the planned ones', () => {
    const active = makeSprintSection(makeSprint({ status: 'active' }));
    const planned = makeSprintSection(makeSprint());
    expect(isActiveSprintSection(active)).toBe(true);
    expect(isActiveSprintSection(planned)).toBe(false);
    expect(isActiveSprintSection(backlogSection)).toBe(false);
    expect(plannedSprintSections(backlogOf([active, planned, backlogSection]))).toEqual([planned]);
  });
});
