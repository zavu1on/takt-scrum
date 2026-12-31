import { describe, expect, it } from 'vitest';
import {
  assertLocalDevelopmentDatabase,
  LocalDatabaseRequiredError,
} from './assert-local-development-database.js';

const LOCAL_URL = 'postgresql://takt:takt@localhost:5440/takt';

const check =
  (databaseUrl: string, nodeEnv = 'development') =>
  () =>
    assertLocalDevelopmentDatabase({ nodeEnv, databaseUrl });

describe('assertLocalDevelopmentDatabase', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])('accepts the local host %s', (host) => {
    expect(check(`postgresql://takt:takt@${host}:5440/takt`)).not.toThrow();
  });

  it.each(['postgresql://takt:takt@127.0.0.1:6543/takt', 'postgres://takt:takt@localhost/takt'])(
    'accepts a local database on another port: %s',
    (url) => {
      expect(check(url)).not.toThrow();
    },
  );

  it.each([
    'postgresql://takt:takt@db.example.com:5432/takt',
    'postgresql://takt:takt@192.168.1.10:5432/takt',
    'postgresql://takt:takt@localhost.example.com:5432/takt',
    'postgresql://takt:takt@0.0.0.0:5432/takt',
    'postgresql://localhost@db.example.com/takt',
    // No host at all: the driver would take it from PGHOST.
    'postgresql:///takt',
    // The path of this protocol is the host.
    'socket://localhost/var/run/postgresql?db=takt',
    'not a url',
  ])('refuses %s', (url) => {
    expect(check(url)).toThrow(LocalDatabaseRequiredError);
  });

  it.each(['host=db.example.com', 'hostaddr=203.0.113.5', 'host=localhost', 'port=1&host='])(
    'refuses a local address with the parameter %s',
    (parameter) => {
      expect(check(`${LOCAL_URL}?${parameter}`)).toThrow(LocalDatabaseRequiredError);
    },
  );

  it.each(['production', 'test'])('refuses the environment %s', (nodeEnv) => {
    expect(check(LOCAL_URL, nodeEnv)).toThrow(LocalDatabaseRequiredError);
  });

  it('explains what the command works with and does not repeat the password', () => {
    let message = '';
    try {
      check('postgresql://takt:s3cret@db.example.com/takt')();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('only with the local development database');
    expect(message).not.toContain('s3cret');
  });
});
