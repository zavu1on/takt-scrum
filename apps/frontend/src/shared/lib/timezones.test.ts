import { listTimezones, searchTimezones, timezoneOffsetLabel } from './timezones';

describe('timezones', () => {
  it('labels the offset from UTC, with UTC itself at +00:00', () => {
    expect(timezoneOffsetLabel('Europe/Moscow', 'ru')).toBe('UTC+03:00');
    expect(timezoneOffsetLabel('America/New_York', 'en')).toMatch(/^UTC-0[45]:00$/);
    expect(timezoneOffsetLabel('UTC', 'en')).toBe('UTC+00:00');
  });

  it('sorts by offset and then by name, and includes UTC', () => {
    const list = listTimezones('en');
    const ids = list.map((zone) => zone.id);
    expect(ids).toContain('UTC');
    expect(ids).toContain('Asia/Tokyo');
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1]!, list[i]!];
      expect(
        a.offsetMinutes < b.offsetMinutes || (a.offsetMinutes === b.offsetMinutes && a.id <= b.id),
        `${a.id} before ${b.id}`,
      ).toBe(true);
    }
  });

  it('finds a zone by its city, ignoring case and treating _ and / as spaces', () => {
    const list = listTimezones('en');
    expect(searchTimezones(list, 'tokyo').map((zone) => zone.id)).toEqual(['Asia/Tokyo']);
    expect(searchTimezones(list, 'new york').map((zone) => zone.id)).toContain('America/New_York');
    expect(searchTimezones(list, 'asia tokyo').map((zone) => zone.id)).toEqual(['Asia/Tokyo']);
    expect(searchTimezones(list, 'nowhere-land')).toEqual([]);
    expect(searchTimezones(list, '  ')).toBe(list);
  });
});
