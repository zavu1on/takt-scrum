import { describe, expect, it } from 'vitest';
import {
  emptyBacklogFilter,
  type BacklogFilter,
  isBacklogFilterActive,
  knownValues,
  NONE,
  readBacklogFilter,
  writeBacklogFilter,
} from './index';

const EPIC = '44444444-4444-4444-8444-444444444444';
const LABEL = '11111111-1111-4111-8111-111111111111';

describe('readBacklogFilter', () => {
  it('reads repeated parameters', () => {
    const params = new URLSearchParams(
      `type=bug&type=story&priority=high&epic=${EPIC}&epic=none&assignee=u1&label=${LABEL}&ready=1&q=вход`,
    );
    expect(readBacklogFilter(params)).toEqual({
      types: ['bug', 'story'],
      priorities: ['high'],
      epicIds: [EPIC, NONE],
      assigneeIds: ['u1'],
      labelIds: [LABEL],
      ready: true,
      query: 'вход',
    });
  });

  it('reads an empty address as an empty filter', () => {
    expect(readBacklogFilter(new URLSearchParams())).toEqual(emptyBacklogFilter());
  });

  it('drops unknown types and priorities', () => {
    const filter = readBacklogFilter(new URLSearchParams('type=bug&type=unknown&priority=huge'));
    expect(filter.types).toEqual(['bug']);
    expect(filter.priorities).toEqual([]);
  });
});

describe('writeBacklogFilter', () => {
  it('writes repeated parameters and keeps the others', () => {
    const params = writeBacklogFilter(new URLSearchParams('issue=TKT-1&type=old'), {
      ...emptyBacklogFilter(),
      types: ['bug', 'story'],
      epicIds: [NONE],
      ready: true,
      query: 'вход',
    });
    expect(params.getAll('type')).toEqual(['bug', 'story']);
    expect(params.getAll('epic')).toEqual(['none']);
    expect(params.get('ready')).toBe('1');
    expect(params.get('q')).toBe('вход');
    expect(params.get('issue')).toBe('TKT-1');
  });

  it('removes the parameters of an empty filter', () => {
    const params = writeBacklogFilter(
      new URLSearchParams('type=bug&ready=1&q=x&issue=TKT-1'),
      emptyBacklogFilter(),
    );
    expect(params.toString()).toBe('issue=TKT-1');
  });

  it('does not change the given params', () => {
    const params = new URLSearchParams('type=bug');
    writeBacklogFilter(params, emptyBacklogFilter());
    expect(params.toString()).toBe('type=bug');
  });
});

describe('isBacklogFilterActive', () => {
  it('is false for an empty filter and a blank search', () => {
    expect(isBacklogFilterActive(emptyBacklogFilter())).toBe(false);
    expect(isBacklogFilterActive({ ...emptyBacklogFilter(), query: '  ' })).toBe(false);
  });

  it.each<Partial<BacklogFilter>>([
    { types: ['bug'] },
    { priorities: ['low'] },
    { epicIds: [NONE] },
    { assigneeIds: ['u1'] },
    { labelIds: [LABEL] },
    { ready: true },
    { query: 'a' },
  ])('is true for %o', (patch) => {
    expect(isBacklogFilterActive({ ...emptyBacklogFilter(), ...patch })).toBe(true);
  });
});

describe('knownValues', () => {
  const filter = {
    ...emptyBacklogFilter(),
    labelIds: [LABEL, '99999999-9999-4999-8999-999999999999'],
    epicIds: [NONE, EPIC, 'gone'],
    assigneeIds: [NONE, 'u1', 'gone'],
  };

  it('drops ids that are not among the loaded options', () => {
    const result = knownValues(filter, {
      labelIds: [LABEL],
      epicIds: [EPIC],
      assigneeIds: ['u1'],
    });
    expect(result.labelIds).toEqual([LABEL]);
    expect(result.epicIds).toEqual([NONE, EPIC]);
    expect(result.assigneeIds).toEqual([NONE, 'u1']);
  });

  it('keeps the ids of a list that is not loaded yet', () => {
    expect(knownValues(filter, {})).toEqual(filter);
  });
});
