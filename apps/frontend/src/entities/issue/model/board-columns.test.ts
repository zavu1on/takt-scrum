import { boardColumnOf, neighbourColumn } from './board-columns';

describe('boardColumnOf', () => {
  it.each([
    ['todo', 'todo'],
    ['in_progress', 'in_progress'],
    ['review', 'review'],
    ['done', 'done'],
  ] as const)('puts %s into %s', (status, column) => {
    expect(boardColumnOf(status)).toBe(column);
  });

  it('puts backlog into To Do', () => {
    expect(boardColumnOf('backlog')).toBe('todo');
  });
});

describe('neighbourColumn', () => {
  it.each([
    ['todo', 'right', 'in_progress'],
    ['in_progress', 'left', 'todo'],
    ['in_progress', 'right', 'review'],
    ['review', 'left', 'in_progress'],
    ['review', 'right', 'done'],
    ['done', 'left', 'review'],
  ] as const)('%s to the %s is %s', (column, direction, expected) => {
    expect(neighbourColumn(column, direction)).toBe(expected);
  });

  it('is null beyond the edges', () => {
    expect(neighbourColumn('todo', 'left')).toBeNull();
    expect(neighbourColumn('done', 'right')).toBeNull();
  });

  it('moves a backlog issue to the right of To Do', () => {
    expect(neighbourColumn(boardColumnOf('backlog'), 'right')).toBe('in_progress');
  });
});
