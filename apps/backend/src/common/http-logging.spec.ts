import { describe, expect, it } from 'vitest';
import { loggedPath } from './http-logging.js';

describe('loggedPath', () => {
  it('drops the query string', () => {
    expect(loggedPath('/api/invitations?token=token-1')).toBe('/api/invitations');
  });

  it.each([
    ['/api/invitations/token-1/accept', '/api/invitations/[Redacted]/accept'],
    ['/api/invitations/token-1/decline', '/api/invitations/[Redacted]/decline'],
  ])('hides the invitation token in %s', (url, logged) => {
    expect(loggedPath(url)).toBe(logged);
  });

  // Express finds the route for any letter case and for percent-encoded letters.
  it.each([
    ['/api/%69nvitations/token-1/accept', '/api/%69nvitations/[Redacted]/accept'],
    ['/API/Invitations/token-1/accept', '/API/Invitations/[Redacted]/accept'],
    ['/%61pi/invitations/token-1', '/%61pi/invitations/[Redacted]'],
    ['//api//invitations//token-1//accept', '//api//invitations//[Redacted]//accept'],
  ])('hides the token when the path is written as %s', (url, logged) => {
    expect(loggedPath(url)).toBe(logged);
  });

  // Express reads `\` as `/` and ignores the fragment, so both forms reach the route.
  it.each([
    ['/api\\invitations\\token-1\\accept#x', '/api/invitations/[Redacted]/accept'],
    ['\\api\\invitations\\token-1', '/api/invitations/[Redacted]'],
    ['/api/invitations/token-1#x', '/api/invitations/[Redacted]'],
    ['/api/invitations/token-1/accept#x?next=1', '/api/invitations/[Redacted]/accept'],
    ['/api/invitations/token-1/accept?next=1#x', '/api/invitations/[Redacted]/accept'],
  ])('hides the token when the path is written as %s', (url, logged) => {
    expect(loggedPath(url)).toBe(logged);
  });

  it.each(['/api/projects#token-1', '/api/projects?next=http://host/a', '/api/projects#://a'])(
    'logs only the path of %s',
    (url) => {
      expect(loggedPath(url)).toBe('/api/projects');
    },
  );

  it('compares a segment that cannot be decoded as it is', () => {
    expect(loggedPath('/api/%E0%A4%A/token-1')).toBe('/api/%E0%A4%A/token-1');
    expect(loggedPath('/api/invitations/%E0%A4%A/accept')).toBe(
      '/api/invitations/[Redacted]/accept',
    );
  });

  it.each(['/api/me/invitations/0190', '/api/organizations/1/invitations/2', '/api/invitations'])(
    'keeps %s as it is',
    (url) => {
      expect(loggedPath(url)).toBe(url);
    },
  );

  // Nothing after the host is left of these addresses, whatever follows it.
  it.each(['http://127.0.0.1#token-1', 'http://127.0.0.1?next=/a'])(
    'logs an empty path for %s',
    (url) => {
      expect(loggedPath(url)).toBe('');
    },
  );

  // The request target of a proxy client holds the scheme and the host, and Express still routes it.
  it.each([
    'http://127.0.0.1/api/invitations/token-1/accept',
    'http://127.0.0.1/api/invitations/token-1/accept?next=1',
    'HTTP://user@localhost:5000/api/invitations/token-1/accept',
    'http://127.0.0.1\\api\\invitations\\token-1\\accept',
    'http:\\\\127.0.0.1\\api\\invitations\\token-1\\accept#x',
  ])('drops the scheme and the host of %s and hides the token', (url) => {
    expect(loggedPath(url)).toBe('/api/invitations/[Redacted]/accept');
  });
});
