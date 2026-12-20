import { describe, expect, it } from 'vitest';
import { AcceptanceCriteria } from './acceptance-criteria.js';
import { InvalidAcceptanceCriteriaError } from './issues.errors.js';

const list = (n: number) => Array.from({ length: n }, () => ({ text: 'x', done: false }));

describe('AcceptanceCriteria', () => {
  it('keeps two criteria in order with their marks', () => {
    const criteria = AcceptanceCriteria.of([
      { text: 'Сборка зелёная', done: true },
      { text: 'Есть тесты', done: false },
    ]);
    expect(criteria.items).toEqual([
      { text: 'Сборка зелёная', done: true },
      { text: 'Есть тесты', done: false },
    ]);
  });

  it('marks a criterion done when the same list comes back with the mark set', () => {
    const marked = AcceptanceCriteria.of([
      { text: 'Сборка зелёная', done: false },
      { text: 'Есть тесты', done: true },
    ]);
    expect(marked.items.map((item) => item.done)).toEqual([false, true]);
  });

  it('trims the text of a criterion', () => {
    expect(AcceptanceCriteria.of([{ text: '  Есть тесты  ', done: false }]).items[0]?.text).toBe(
      'Есть тесты',
    );
  });

  it('rejects a criterion made of spaces', () => {
    expect(() => AcceptanceCriteria.of([{ text: '   ', done: false }])).toThrow(
      InvalidAcceptanceCriteriaError,
    );
  });

  it('accepts a criterion of 500 characters and rejects 501', () => {
    expect(() => AcceptanceCriteria.of([{ text: 'a'.repeat(500), done: false }])).not.toThrow();
    expect(() => AcceptanceCriteria.of([{ text: 'a'.repeat(501), done: false }])).toThrow(
      InvalidAcceptanceCriteriaError,
    );
  });

  it('accepts 50 criteria and rejects 51', () => {
    expect(AcceptanceCriteria.of(list(50)).items).toHaveLength(50);
    expect(() => AcceptanceCriteria.of(list(51))).toThrow(InvalidAcceptanceCriteriaError);
  });

  it('can be empty', () => {
    expect(AcceptanceCriteria.empty().items).toEqual([]);
  });
});
