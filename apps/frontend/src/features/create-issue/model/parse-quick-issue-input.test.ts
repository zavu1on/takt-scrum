import { parseQuickIssueInput } from './parse-quick-issue-input';

const ok = (type: string, title: string, storyPoints: number | null) => ({
  ok: true,
  value: { type, title, storyPoints },
});

describe('parseQuickIssueInput', () => {
  it('reads a type and an estimate', () => {
    expect(parseQuickIssueInput('/bug #5 Падает вход')).toEqual(ok('bug', 'Падает вход', 5));
  });

  it('accepts prefixes in any order and case', () => {
    expect(parseQuickIssueInput('#3 /STORY Онбординг')).toEqual(ok('story', 'Онбординг', 3));
  });

  it('makes a Task without an estimate when there are no prefixes', () => {
    expect(parseQuickIssueInput('Настроить CI')).toEqual(ok('task', 'Настроить CI', null));
  });

  it('keeps a prefix inside the title', () => {
    expect(parseQuickIssueInput('Поддержка #1 клиента /bug')).toEqual(
      ok('task', 'Поддержка #1 клиента /bug', null),
    );
  });

  it('keeps an unknown prefix in the title', () => {
    expect(parseQuickIssueInput('/docs Обновить README')).toEqual(
      ok('task', '/docs Обновить README', null),
    );
  });

  it('lets a repeated prefix replace the earlier one', () => {
    expect(parseQuickIssueInput('/bug /story #2 #8 Тест')).toEqual(ok('story', 'Тест', 8));
  });

  it('starts the title with a non-integer estimate', () => {
    expect(parseQuickIssueInput('#2.5 Тест')).toEqual(ok('task', '#2.5 Тест', null));
  });

  it('keeps the spaces inside the title', () => {
    expect(parseQuickIssueInput('  /bug   Два  слова  ')).toEqual(ok('bug', 'Два  слова', null));
  });

  it('rejects an estimate out of the scale', () => {
    expect(parseQuickIssueInput('#4 Настроить CI')).toEqual({
      ok: false,
      error: 'storyPointsOutOfScale',
    });
  });

  it('rejects an estimate of an epic', () => {
    expect(parseQuickIssueInput('/epic #5 Онбординг')).toEqual({
      ok: false,
      error: 'epicEstimate',
    });
  });

  it('requires a title after the prefixes', () => {
    expect(parseQuickIssueInput('/bug #5')).toEqual({ ok: false, error: 'titleRequired' });
    expect(parseQuickIssueInput('')).toEqual({ ok: false, error: 'titleRequired' });
    expect(parseQuickIssueInput('   ')).toEqual({ ok: false, error: 'titleRequired' });
  });

  it('rejects a title longer than 255 characters', () => {
    expect(parseQuickIssueInput('я'.repeat(256))).toEqual({ ok: false, error: 'titleTooLong' });
    expect(parseQuickIssueInput('я'.repeat(255)).ok).toBe(true);
  });
});
