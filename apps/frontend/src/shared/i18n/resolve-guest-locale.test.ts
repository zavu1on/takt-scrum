import { resolveGuestLocale } from './resolve-guest-locale';

describe('resolveGuestLocale', () => {
  it('prefers the stored choice over the browser languages', () => {
    expect(resolveGuestLocale('ru', ['en-US'])).toBe('ru');
    expect(resolveGuestLocale('en', ['ru-RU'])).toBe('en');
  });

  it('takes the first browser language that starts with ru or en', () => {
    expect(resolveGuestLocale(null, ['en-US', 'de'])).toBe('en');
    expect(resolveGuestLocale(null, ['de', 'ru-RU', 'en'])).toBe('ru');
  });

  it('falls back to Russian when no browser language is supported', () => {
    expect(resolveGuestLocale(null, ['de'])).toBe('ru');
    expect(resolveGuestLocale(null, [])).toBe('ru');
  });

  it('ignores an unsupported stored value', () => {
    expect(resolveGuestLocale('de', ['en-GB'])).toBe('en');
  });

  it('does not take a language that only contains ru or en inside', () => {
    expect(resolveGuestLocale(null, ['fr-en', 'ent'])).toBe('ru');
  });
});
