import { initials } from './initials';

describe('initials', () => {
  it.each([
    ['Анна Ковалёва', 'АК'],
    ['boris-dev', 'B'],
    ['  anna   maria  lee ', 'AM'],
    ['', ''],
  ])('turns %j into %j', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
