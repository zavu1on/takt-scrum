import type { BacklogResponse } from '@takt/contracts';
import { makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { moveMenuTargets } from './move-menu-targets';

describe('moveMenuTargets', () => {
  const one = makeSprint({ name: 'Спринт 1' });
  const two = makeSprint({ name: 'Спринт 2' });

  it('offers every planned sprint for an issue of the backlog', () => {
    const issue = makeIssue();
    const backlog: BacklogResponse = {
      sections: [
        makeSprintSection(one),
        makeSprintSection(two),
        { kind: 'backlog', issues: [issue] },
      ],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([
      { sprintId: one.id, sprintName: 'Спринт 1', afterIssueId: null },
      { sprintId: two.id, sprintName: 'Спринт 2', afterIssueId: null },
    ]);
  });

  it('offers the other sprints and the backlog for an issue of a sprint', () => {
    const issue = makeIssue();
    const backlog: BacklogResponse = {
      sections: [
        makeSprintSection(one, [issue]),
        makeSprintSection(two),
        { kind: 'backlog', issues: [] },
      ],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([
      { sprintId: two.id, sprintName: 'Спринт 2', afterIssueId: null },
      { sprintId: null, sprintName: null, afterIssueId: null },
    ]);
  });

  it('anchors on the last issue of a sprint, which is the end of the section', () => {
    const issue = makeIssue();
    const first = makeIssue();
    const last = makeIssue();
    const backlog: BacklogResponse = {
      sections: [makeSprintSection(one, [first, last]), { kind: 'backlog', issues: [issue] }],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([
      { sprintId: one.id, sprintName: 'Спринт 1', afterIssueId: last.id },
    ]);
  });

  it('offers the active sprint first for an issue of the backlog', () => {
    const issue = makeIssue();
    const inActive = makeIssue();
    const active = makeSprint({ name: 'Спринт 1', status: 'active' });
    const planned = makeSprint({ name: 'Спринт 2' });
    const backlog: BacklogResponse = {
      sections: [
        makeSprintSection(active, [inActive]),
        makeSprintSection(planned),
        { kind: 'backlog', issues: [issue] },
      ],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([
      { sprintId: active.id, sprintName: 'Спринт 1', afterIssueId: inActive.id },
      { sprintId: planned.id, sprintName: 'Спринт 2', afterIssueId: null },
    ]);
  });

  it('offers the planned sprint and the backlog, not the active sprint, for an issue of the active sprint', () => {
    const issue = makeIssue();
    const active = makeSprint({ name: 'Спринт 1', status: 'active' });
    const planned = makeSprint({ name: 'Спринт 2' });
    const backlog: BacklogResponse = {
      sections: [
        makeSprintSection(active, [issue]),
        makeSprintSection(planned),
        { kind: 'backlog', issues: [] },
      ],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([
      { sprintId: planned.id, sprintName: 'Спринт 2', afterIssueId: null },
      { sprintId: null, sprintName: null, afterIssueId: null },
    ]);
  });

  it('offers nothing for an epic', () => {
    const epic = makeIssue({ type: 'epic' });
    const backlog: BacklogResponse = {
      sections: [makeSprintSection(one), { kind: 'backlog', issues: [epic] }],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(epic, backlog)).toEqual([]);
  });

  it('offers nothing in a backlog without sprints', () => {
    const issue = makeIssue();
    const backlog: BacklogResponse = {
      sections: [{ kind: 'backlog', issues: [issue] }],
      velocity: null,
      velocitySprints: 0,
    };
    expect(moveMenuTargets(issue, backlog)).toEqual([]);
  });
});
