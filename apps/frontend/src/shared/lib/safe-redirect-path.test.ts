import { safeRedirectPath } from './safe-redirect-path';

describe('safeRedirectPath', () => {
  it.each(['//evil.example', 'https://evil.example', '/\\evil.example', '\\evil.example', ''])(
    'rejects %j',
    (value) => {
      expect(safeRedirectPath(value)).toBeNull();
    },
  );

  it.each(['/onboarding', '/projects/1?tab=board&x=1', '/a#hash'])('accepts %j', (value) => {
    expect(safeRedirectPath(value)).toBe(value);
  });

  it('returns null for missing values', () => {
    expect(safeRedirectPath(null)).toBeNull();
    expect(safeRedirectPath(undefined)).toBeNull();
  });
});
