import { createSprintFormSchema } from './create-sprint-form';

const valid = { name: 'Спринт 2', startDate: '2027-01-18', endDate: '2027-01-31' };

function messages(values: unknown) {
  const result = createSprintFormSchema.safeParse(values);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

describe('createSprintFormSchema', () => {
  it('accepts the values of a sprint', () => {
    expect(messages(valid)).toEqual([]);
  });

  it('asks for a name when it is empty or blank', () => {
    expect(messages({ ...valid, name: '' })).toEqual(['name: sprints:form.errors.nameRequired']);
    expect(messages({ ...valid, name: '   ' })).toEqual(['name: sprints:form.errors.nameRequired']);
  });

  it('rejects a name of 65 characters and accepts 64', () => {
    expect(messages({ ...valid, name: 'a'.repeat(65) })).toEqual([
      'name: sprints:form.errors.nameTooLong',
    ]);
    expect(messages({ ...valid, name: 'a'.repeat(64) })).toEqual([]);
  });

  it('rejects an end before the start on the end date field', () => {
    expect(messages({ ...valid, startDate: '2027-01-18', endDate: '2027-01-17' })).toEqual([
      'endDate: sprints:form.errors.endBeforeStart',
    ]);
  });

  it('accepts a sprint of one day', () => {
    expect(messages({ ...valid, startDate: '2027-01-18', endDate: '2027-01-18' })).toEqual([]);
  });
});
