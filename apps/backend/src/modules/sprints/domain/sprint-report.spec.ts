import { describe, expect, it } from 'vitest';
import { type ReportedIssue, SprintReport } from './sprint-report.js';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChange,
  type SprintScopeChangeBase,
} from './sprint-scope-change.js';
import { SprintScopeItem, SprintScopeOutcomes } from './sprint-scope-item.js';

const { Done, CarriedOver, Removed } = SprintScopeOutcomes;

/** The record of an issue of the completed sprint; by default it was in the commitment. */
const anItem = (
  issueId: string,
  pointsAtAdd: number | null,
  outcome: SprintScopeOutcomes | null,
  committed = true,
) =>
  SprintScopeItem.restore({
    sprintId: 'sprint-1',
    organizationId: 'org-1',
    issueId,
    addedAt: new Date('2027-01-04T09:00:00Z'),
    removedAt: outcome === Removed ? new Date('2027-01-08T09:00:00Z') : null,
    committed,
    pointsAtAdd,
    outcome,
  });

/** A log entry of an issue at a time of 6 January 2027. */
const at = (issueId: string, time: string, id = `${issueId}-${time}`): SprintScopeChangeBase => ({
  id,
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId,
  actorId: 'anna',
  occurredAt: new Date(`2027-01-06T${time}:00Z`),
});

/** «Обычный спринт»: `TKT-4` added, `TKT-2` re-estimated from 3 to 5, `TKT-3` removed. */
const ordinary = () => ({
  items: [
    anItem('TKT-1', 5, Done),
    anItem('TKT-2', 3, CarriedOver),
    anItem('TKT-3', 2, Removed),
    anItem('TKT-4', 3, CarriedOver, false),
  ],
  changes: [
    IssueAddedToSprint.of(at('TKT-4', '10:00'), 3),
    IssueEstimateChangedInSprint.of(at('TKT-2', '11:00'), 3, 5),
    IssueRemovedFromSprint.of(at('TKT-3', '12:00'), 2),
  ] as SprintScopeChange[],
});

/** «Тихий спринт»: 5, 3 and 2 SP, only `TKT-1` is done; the open issues are carried over. */
const quiet = () => [
  anItem('TKT-1', 5, Done),
  anItem('TKT-2', 3, CarriedOver),
  anItem('TKT-3', 2, CarriedOver),
];

/** The quiet sprint with other records for some of the issues, and with new ones. */
const quietWith = (...others: SprintScopeItem[]) => [
  ...quiet().filter((item) => !others.some((other) => other.issueId === item.issueId)),
  ...others,
];

interface EqualityCase {
  rule: string;
  items: SprintScopeItem[];
  changes: SprintScopeChange[];
  /** Committed + added + estimate change = completed + carried over + removed. */
  points: [number, number, number, number, number, number];
  /** Committed + added = completed + carried over + removed. */
  issues: [number, number, number, number, number];
}

const equalityCases: EqualityCase[] = [
  {
    rule: 'keeps the equality of the ordinary sprint',
    ...ordinary(),
    points: [10, 3, 2, 5, 8, 2],
    issues: [3, 1, 1, 2, 1],
  },
  {
    rule: 'counts a lower estimate as a negative change',
    items: quiet(),
    changes: [IssueEstimateChangedInSprint.of(at('TKT-2', '10:00'), 3, 2)],
    points: [10, 0, -1, 5, 4, 0],
    issues: [3, 0, 1, 2, 0],
  },
  {
    rule: 'counts no change for an estimate that came back',
    items: quiet(),
    changes: [
      IssueEstimateChangedInSprint.of(at('TKT-2', '10:00'), 3, 8),
      IssueEstimateChangedInSprint.of(at('TKT-2', '11:00'), 8, 3),
    ],
    points: [10, 0, 0, 5, 5, 0],
    issues: [3, 0, 1, 2, 0],
  },
  {
    rule: 'keeps the change of an estimate of an issue that was removed afterwards',
    items: quietWith(anItem('TKT-2', 3, Removed)),
    changes: [
      IssueEstimateChangedInSprint.of(at('TKT-2', '10:00'), 3, 8),
      IssueRemovedFromSprint.of(at('TKT-2', '11:00'), 8),
    ],
    points: [10, 0, 5, 5, 2, 8],
    issues: [3, 0, 1, 1, 1],
  },
  {
    rule: 'counts an estimate given after the issue was added as a change',
    items: quietWith(anItem('TKT-5', null, CarriedOver, false)),
    changes: [
      IssueAddedToSprint.of(at('TKT-5', '10:00'), null),
      IssueEstimateChangedInSprint.of(at('TKT-5', '11:00'), null, 2),
    ],
    points: [10, 0, 2, 5, 7, 0],
    issues: [3, 1, 1, 3, 0],
  },
  {
    rule: 'counts an added issue that is not done as added and carried over',
    items: quietWith(anItem('TKT-4', 3, CarriedOver, false)),
    changes: [IssueAddedToSprint.of(at('TKT-4', '10:00'), 3)],
    points: [10, 3, 0, 5, 8, 0],
    issues: [3, 1, 1, 3, 0],
  },
  {
    rule: 'counts an added issue that left again as added and removed',
    items: quietWith(anItem('TKT-4', 3, Removed, false)),
    changes: [
      IssueAddedToSprint.of(at('TKT-4', '10:00'), 3),
      IssueRemovedFromSprint.of(at('TKT-4', '11:00'), 3),
    ],
    points: [10, 3, 0, 5, 5, 3],
    issues: [3, 1, 1, 2, 1],
  },
  {
    rule: 'keeps a committed issue that left and came back as committed, with its new estimate',
    items: quiet(),
    changes: [
      IssueRemovedFromSprint.of(at('TKT-2', '10:00'), 3),
      // The estimate changed in the backlog, so the log has only the estimate of the return.
      IssueAddedToSprint.of(at('TKT-2', '11:00'), 5),
    ],
    points: [10, 0, 2, 5, 7, 0],
    issues: [3, 0, 1, 2, 0],
  },
  {
    rule: 'counts an added issue that left and came back once',
    items: quietWith(anItem('TKT-4', 3, CarriedOver, false)),
    changes: [
      IssueAddedToSprint.of(at('TKT-4', '10:00'), 3),
      IssueRemovedFromSprint.of(at('TKT-4', '11:00'), 3),
      IssueAddedToSprint.of(at('TKT-4', '12:00'), 3),
    ],
    points: [10, 3, 0, 5, 8, 0],
    issues: [3, 1, 1, 3, 0],
  },
  {
    // The deletion of an issue of an active sprint writes a removal.
    rule: 'counts an issue deleted before the completion as removed',
    items: quietWith(anItem('TKT-3', 2, Removed)),
    changes: [IssueRemovedFromSprint.of(at('TKT-3', '10:00'), 2)],
    points: [10, 0, 0, 5, 3, 2],
    issues: [3, 0, 1, 1, 1],
  },
  {
    rule: 'counts a done issue that left the sprint as removed, not as completed',
    items: quietWith(anItem('TKT-1', 5, Removed)),
    changes: [IssueRemovedFromSprint.of(at('TKT-1', '10:00'), 5)],
    points: [10, 0, 0, 0, 5, 5],
    issues: [3, 0, 0, 2, 1],
  },
  {
    rule: 'counts an issue without an estimate as 0 SP and as one issue',
    items: quietWith(anItem('TKT-5', null, CarriedOver, false)),
    changes: [IssueAddedToSprint.of(at('TKT-5', '10:00'), null)],
    points: [10, 0, 0, 5, 5, 0],
    issues: [3, 1, 1, 3, 0],
  },
];

describe('Sprint report', () => {
  it('counts an issue as committed when it was in the sprint at the start, otherwise as added', () => {
    const report = SprintReport.of(ordinary());

    expect(report.issues.map((issue) => [issue.issueId, issue.committed])).toEqual([
      ['TKT-1', true],
      ['TKT-2', true],
      ['TKT-3', true],
      ['TKT-4', false],
    ]);
  });

  it('ends each issue as done, carried over or removed', () => {
    const report = SprintReport.of(ordinary());

    expect(report.issues.map((issue) => [issue.issueId, issue.outcome])).toEqual([
      ['TKT-1', 'done'],
      ['TKT-2', 'carried_over'],
      ['TKT-3', 'removed'],
      ['TKT-4', 'carried_over'],
    ]);
  });

  it('keeps the first estimate and takes the last one from the last log entry of the issue', () => {
    const report = SprintReport.of(ordinary());

    expect(
      report.issues.map((issue) => [issue.issueId, issue.firstPoints, issue.lastPoints]),
    ).toEqual([
      ['TKT-1', 5, 5],
      ['TKT-2', 3, 5],
      ['TKT-3', 2, 2],
      ['TKT-4', 3, 3],
    ]);
  });

  it('takes the later entry by id when two entries have the same time', () => {
    const report = SprintReport.of({
      items: [anItem('TKT-2', 3, CarriedOver)],
      changes: [
        IssueEstimateChangedInSprint.of(at('TKT-2', '10:00', 'c2'), 8, 5),
        IssueEstimateChangedInSprint.of(at('TKT-2', '10:00', 'c1'), 3, 8),
      ],
    });

    expect(report.issues[0]?.lastPoints).toBe(5);
  });

  it('rejects a record without an outcome, which would break the equality', () => {
    expect(() => SprintReport.of({ items: [anItem('TKT-1', 5, null)], changes: [] })).toThrow(
      'The record of the issue TKT-1 has no outcome',
    );
  });

  it('sums the six numbers of the ordinary sprint as 10 + 3 + 2 = 5 + 8 + 2', () => {
    expect(SprintReport.of(ordinary()).points).toEqual({
      committed: 10,
      added: 3,
      estimateChange: 2,
      completed: 5,
      carriedOver: 8,
      removed: 2,
    });
  });

  it.each(equalityCases)('$rule', ({ items, changes, points, issues }) => {
    const report = SprintReport.of({ items, changes });

    const { committed, added, estimateChange, completed, carriedOver, removed } = report.points;
    expect([committed, added, estimateChange, completed, carriedOver, removed]).toEqual(points);
    const count = (matches: (issue: ReportedIssue) => boolean) =>
      report.issues.filter(matches).length;
    expect([
      count((issue) => issue.committed),
      count((issue) => !issue.committed),
      count((issue) => issue.outcome === Done),
      count((issue) => issue.outcome === CarriedOver),
      count((issue) => issue.outcome === Removed),
    ]).toEqual(issues);
  });

  it('keeps the empty first estimate of an issue that got one after it was added', () => {
    const report = SprintReport.of({
      items: [anItem('TKT-5', null, CarriedOver, false)],
      changes: [IssueEstimateChangedInSprint.of(at('TKT-5', '11:00'), null, 2)],
    });

    expect(report.issues[0]).toMatchObject({ firstPoints: null, lastPoints: 2 });
  });
});
