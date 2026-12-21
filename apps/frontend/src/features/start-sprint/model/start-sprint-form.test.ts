import { SPRINT_GOAL_MAX } from '@takt/contracts';
import { startSprintFormSchema } from './start-sprint-form';

const valid = { goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-17' };

function messages(values: unknown) {
  const result = startSprintFormSchema.safeParse(values);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

describe('startSprintFormSchema', () => {
  it('accepts a goal with the dates of the sprint', () => {
    expect(messages(valid)).toEqual([]);
  });

  it('asks for a goal when it is empty or blank', () => {
    expect(messages({ ...valid, goal: '' })).toEqual(['goal: sprints:start.dialog.goalRequired']);
    expect(messages({ ...valid, goal: '   ' })).toEqual([
      'goal: sprints:start.dialog.goalRequired',
    ]);
  });

  it('accepts a goal of the maximum length and rejects a longer one', () => {
    expect(messages({ ...valid, goal: 'a'.repeat(SPRINT_GOAL_MAX) })).toEqual([]);
    expect(messages({ ...valid, goal: 'a'.repeat(SPRINT_GOAL_MAX + 1) })).toHaveLength(1);
  });

  it('rejects an end before the start on the end date field', () => {
    expect(messages({ ...valid, endDate: '2027-01-03' })).toEqual([
      'endDate: sprints:form.errors.endBeforeStart',
    ]);
  });

  it('accepts a sprint of one day', () => {
    expect(messages({ ...valid, endDate: '2027-01-04' })).toEqual([]);
  });
});
