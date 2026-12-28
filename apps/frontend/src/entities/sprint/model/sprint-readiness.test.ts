import { makeSprintOverview } from '@/test/sprints';
import { sprintReadiness } from './sprint-readiness';

const planned = (
  issues: number,
  points: number,
  unestimatedIssues = 0,
  velocity: number | null = 20,
) =>
  makeSprintOverview({
    progress: { issues, doneIssues: 0, points, donePoints: 0, unestimatedIssues },
    velocity,
    velocitySprints: velocity === null ? 0 : 3,
  });

describe('sprintReadiness', () => {
  it('passes all items of a sprint with estimated issues within velocity', () => {
    expect(sprintReadiness(planned(2, 13))).toEqual([
      { id: 'hasIssues', passed: true },
      { id: 'allEstimated', passed: true, unestimated: 0 },
      { id: 'withinVelocity', passed: true, points: 13, velocity: 20, velocitySprints: 3 },
    ]);
  });

  it('fails the first two items of an empty sprint', () => {
    expect(sprintReadiness(planned(0, 0, 0, null))).toEqual([
      { id: 'hasIssues', passed: false },
      { id: 'allEstimated', passed: false, unestimated: 0 },
    ]);
  });

  it('counts the issues without an estimate', () => {
    expect(sprintReadiness(planned(3, 5, 2))).toContainEqual({
      id: 'allEstimated',
      passed: false,
      unestimated: 2,
    });
  });

  it.each([
    [24, false],
    [23, true],
  ])('with velocity 20 and %i SP passes the velocity item: %s', (points, passed) => {
    expect(sprintReadiness(planned(2, points))).toContainEqual({
      id: 'withinVelocity',
      passed,
      points,
      velocity: 20,
      velocitySprints: 3,
    });
  });

  it('shows the velocity rounded and compares with the exact one', () => {
    expect(sprintReadiness(planned(2, 25, 0, 62 / 3))).toContainEqual({
      id: 'withinVelocity',
      passed: false,
      points: 25,
      velocity: 21,
      velocitySprints: 3,
    });
  });

  it('has no velocity item without completed sprints', () => {
    expect(sprintReadiness(planned(2, 13, 0, null)).map((item) => item.id)).toEqual([
      'hasIssues',
      'allEstimated',
    ]);
  });
});
